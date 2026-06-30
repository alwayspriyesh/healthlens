import re
import logging
from typing import List, Dict, Any, Optional, Tuple
import torch
from transformers import AutoTokenizer, AutoModel
from app.core.db import get_db_cursor

logger = logging.getLogger("healthlens.rag")

MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"
tokenizer: Optional[AutoTokenizer] = None
model: Optional[AutoModel] = None
model_load_attempted = False


def ensure_embedding_model() -> Tuple[Optional[AutoTokenizer], Optional[AutoModel]]:
    """
    Lazily loads the local embedding model.
    This keeps API startup healthy even when model download is unavailable.
    """
    global tokenizer, model, model_load_attempted

    if tokenizer is not None and model is not None:
        return tokenizer, model

    if model_load_attempted:
        return None, None

    model_load_attempted = True

    try:
        logger.info("Initializing HuggingFace embedding model: %s", MODEL_NAME)
        tokenizer = AutoTokenizer.from_pretrained(MODEL_NAME)
        model = AutoModel.from_pretrained(MODEL_NAME)
        logger.info("Embedding model initialized successfully.")
        return tokenizer, model
    except Exception as exc:
        logger.warning("Embedding model unavailable; RAG vector features will be skipped: %s", exc)
        tokenizer = None
        model = None
        return None, None

def mean_pooling(model_output, attention_mask):
    token_embeddings = model_output[0]
    input_mask_expanded = attention_mask.unsqueeze(-1).expand(token_embeddings.size()).float()
    return torch.sum(token_embeddings * input_mask_expanded, 1) / torch.clamp(input_mask_expanded.sum(1), min=1e-9)

def get_embedding(text: str) -> List[float]:
    """
    Generates a 384-dimensional vector embedding for the input text.
    """
    try:
        local_tokenizer, local_model = ensure_embedding_model()
        if local_tokenizer is None or local_model is None:
            raise RuntimeError("Embedding model is unavailable in the current environment.")

        encoded_input = local_tokenizer(text, padding=True, truncation=True, return_tensors='pt')
        with torch.no_grad():
            model_output = local_model(**encoded_input)
        sentence_embeddings = mean_pooling(model_output, encoded_input['attention_mask'])
        sentence_embeddings = torch.nn.functional.normalize(sentence_embeddings, p=2, dim=1)
        return sentence_embeddings[0].tolist()
    except Exception as e:
        logger.error(f"Failed to generate embedding: {str(e)}")
        raise RuntimeError(f"Embedding generation failed: {str(e)}")

def split_text_into_chunks(text: str, chunk_size: int = 500, overlap: int = 100) -> List[str]:
    """
    Splits raw report text into overlapping text chunks.
    """
    if not text:
        return []
        
    words = text.split()
    chunks = []
    
    # Standard sliding window over words
    i = 0
    while i < len(words):
        chunk_words = words[i : i + chunk_size]
        chunks.append(" ".join(chunk_words))
        i += chunk_size - overlap
        
    return chunks

def save_report_chunks(report_id: str, user_id: str, raw_text: str):
    """
    Splits text, embeds each chunk, and saves it in public.report_chunks.
    """
    chunks = split_text_into_chunks(raw_text)
    if not chunks:
        return
        
    logger.info(f"Chunked report {report_id} into {len(chunks)} pieces. Generating embeddings...")
    
    try:
        with get_db_cursor(commit=True) as cur:
            for idx, chunk in enumerate(chunks):
                embedding = get_embedding(chunk)
                cur.execute(
                    """
                    INSERT INTO public.report_chunks (report_id, user_id, content, embedding, chunk_index)
                    VALUES (%s, %s, %s, %s, %s)
                    """,
                    (report_id, user_id, chunk, embedding, idx)
                )
    except Exception as e:
        logger.error(f"Failed to save report chunks: {str(e)}")
        raise e

def similarity_search_reports(query: str, user_id: str, limit: int = 4) -> List[Dict[str, Any]]:
    """
    Performs cosine similarity search using pgvector on report chunks.
    """
    try:
        query_vector = get_embedding(query)
        with get_db_cursor() as cur:
            cur.execute(
                """
                SELECT content, report_id, 1 - (embedding <=> %s::vector) AS similarity
                FROM public.report_chunks
                WHERE user_id = %s
                ORDER BY embedding <=> %s::vector ASC
                LIMIT %s
                """,
                (query_vector, user_id, query_vector, limit)
            )
            results = cur.fetchall()
        return results
    except Exception as e:
        logger.error(f"Report chunks similarity search failed: {str(e)}")
        return []

def similarity_search_knowledge(query: str, limit: int = 3) -> List[Dict[str, Any]]:
    """
    Performs cosine similarity search using pgvector on the medical knowledge base.
    """
    try:
        query_vector = get_embedding(query)
        with get_db_cursor() as cur:
            cur.execute(
                """
                SELECT biomarker_name, topic, content, 1 - (embedding <=> %s::vector) AS similarity
                FROM public.medical_knowledge
                ORDER BY embedding <=> %s::vector ASC
                LIMIT %s
                """,
                (query_vector, query_vector, limit)
            )
            results = cur.fetchall()
        return results
    except Exception as e:
        logger.error(f"Medical knowledge similarity search failed: {str(e)}")
        return []

def seed_medical_knowledge_if_empty():
    """
    Checks if the medical knowledge base is seeded. If empty, populates it
    with standard baseline clinical biomarker references.
    """
    try:
        with get_db_cursor() as cur:
            cur.execute("SELECT COUNT(*) as count FROM public.medical_knowledge")
            count = cur.fetchone()["count"]
            
        if count > 0:
            logger.info("Medical knowledge base already seeded.")
            return

        if ensure_embedding_model()[0] is None:
            logger.warning("Skipping medical knowledge seeding because embeddings are unavailable.")
            return
            
        logger.info("Seeding medical knowledge base with baseline biomarker reference insights...")
        
        seeds = [
            {
                "biomarker_name": "LDL",
                "topic": "Understanding Low-Density Lipoprotein (LDL) Cholesterol",
                "content": "LDL is known as 'bad' cholesterol because high levels can build up in walls of arteries, forming plaque (atherosclerosis) and increasing risk of heart disease and stroke. Normal ranges are typically under 100 mg/dL. High LDL can be caused by saturated fat diets, lack of physical activity, smoking, or genetics. Improvements are achieved through aerobic exercise, eating soluble fiber, and reducing saturated fats."
            },
            {
                "biomarker_name": "Vitamin D",
                "topic": "Understanding Vitamin D Deficiencies and Health Impacts",
                "content": "Vitamin D is essential for bone health, absorbing calcium, and supporting immune system functions. Normal values range between 30 and 100 ng/mL. Levels below 30 ng/mL indicate insufficiency, and below 20 ng/mL indicate deficiency. Common causes include inadequate sunlight exposure, dark skin pigmentation, obesity, or malabsorption. Symptoms include fatigue and bone pain. Mitigations include supplementation and direct sunlight."
            },
            {
                "biomarker_name": "Hemoglobin",
                "topic": "Understanding Hemoglobin and Anemia Risks",
                "content": "Hemoglobin is the iron-containing protein in red blood cells that carries oxygen from your lungs to the rest of the body. Normal ranges are 13.8 to 17.2 g/dL for men and 12.1 to 15.1 g/dL for women. Low hemoglobin indicates anemia, causing fatigue, dizziness, and shortness of breath. Iron deficiency is the most common cause. High levels may indicate dehydration or erythrocytosis."
            },
            {
                "biomarker_name": "TSH",
                "topic": "Thyroid Stimulating Hormone (TSH) and Metabolism",
                "content": "TSH is produced by the pituitary gland to control thyroid hormone levels in blood. The standard normal range is 0.4 to 4.0 uIU/mL. High TSH indicates hypothyroidism (underactive thyroid), where the body metabolism slows down, causing weight gain and fatigue. Low TSH indicates hyperthyroidism (overactive thyroid), causing anxiety, weight loss, and rapid heart rate."
            },
            {
                "biomarker_name": "HbA1c",
                "topic": "HbA1c and Long-term Blood Glucose Monitoring",
                "content": "HbA1c (Glycated Hemoglobin) reflects average blood sugar levels over the past 2 to 3 months. Normal levels are below 5.7%. A range of 5.7% to 6.4% indicates prediabetes, and 6.5% or higher indicates diabetes. Lowering HbA1c is managed via low glycemic index diets, regular cardiovascular exercise, weight loss, and medication as prescribed."
            },
            {
                "biomarker_name": "Creatinine",
                "topic": "Creatinine and Kidney Filtration Health",
                "content": "Creatinine is a waste product from muscle breakdown, filtered out of blood by kidneys. Normal ranges are 0.6 to 1.2 mg/dL. Elevated creatinine indicates kidneys are not filtering efficiently, potentially signaling acute kidney injury or chronic kidney disease. High levels can also be caused by dehydration, high muscle mass, or heavy protein diets."
            }
        ]
        
        with get_db_cursor(commit=True) as cur:
            for seed in seeds:
                embedding = get_embedding(seed["content"])
                cur.execute(
                    """
                    INSERT INTO public.medical_knowledge (biomarker_name, topic, content, embedding)
                    VALUES (%s, %s, %s, %s)
                    """,
                    (seed["biomarker_name"], seed["topic"], seed["content"], embedding)
                )
        logger.info("Successfully seeded medical knowledge base.")
    except Exception as e:
        logger.error(f"Failed to seed medical knowledge database: {str(e)}")
