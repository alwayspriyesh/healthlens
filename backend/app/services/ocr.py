import os
import tempfile
import pytesseract
import logging
from PIL import Image
from pdf2image import convert_from_path
from supabase import create_client, Client

from app.core.config import settings

logger = logging.getLogger("healthlens.ocr")

# Initialize Supabase client with service role key to bypass RLS for background jobs
supabase: Client = create_client(settings.SUPABASE_URL, settings.SUPABASE_SERVICE_ROLE_KEY)

# Ensure temp directory exists inside workspace
TEMP_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "temp")
os.makedirs(TEMP_DIR, exist_ok=True)

def download_storage_file(file_path: str) -> str:
    """
    Downloads the file from Supabase Storage bucket 'reports'
    and saves it locally inside the workspace temp folder.
    Returns the local path.
    """
    file_name = file_path.split("/")[-1]
    local_path = os.path.join(TEMP_DIR, file_name)
    
    try:
        # Download from reports bucket
        response = supabase.storage.from_("reports").download(file_path)
        with open(local_path, "wb") as f:
            f.write(response)
        return local_path
    except Exception as e:
        if os.path.exists(local_path):
            os.remove(local_path)
        raise RuntimeError(f"Failed to download report from storage: {str(e)}")

def extract_text_from_image(image_path: str) -> str:
    """
    Extracts text from a single image using Tesseract OCR with advanced PIL and NumPy preprocessing.
    """
    try:
        from PIL import ImageEnhance, ImageFilter
        import numpy as np
        img = Image.open(image_path)
        
        # --- Preprocessing Pipeline ---
        # 1. Convert to grayscale
        img = img.convert('L')
        
        # 2. Rotation Correction using Orientation and Script Detection (OSD)
        try:
            osd = pytesseract.image_to_osd(img)
            rotation = 0
            for line in osd.split('\n'):
                if 'Rotate:' in line:
                    rotation = int(line.split(':')[-1].strip())
                    break
            if rotation in [90, 180, 270]:
                logger.info(f"Correcting image rotation: rotating {rotation} degrees counter-clockwise to align upright...")
                img = img.rotate(360 - rotation, expand=True)
        except Exception as osd_err:
            logger.debug(f"Orientation detection (OSD) skipped or failed: {str(osd_err)}")
            
        # 3. Resize/Upscale to make characters larger and clearer if resolution is low
        width, height = img.size
        min_side = min(width, height)
        if min_side < 2000:
            factor = max(2, int(2000 / min_side))
            img = img.resize((width * factor, height * factor), Image.Resampling.LANCZOS)
            
        # 4. Local Adaptive Thresholding (removes shadows, gradients, folds, uneven lighting)
        # We estimate local background using a Gaussian blur, then binarize
        blur_radius = 31
        img_blur = img.filter(ImageFilter.GaussianBlur(blur_radius))
        
        arr_orig = np.array(img, dtype=np.float32)
        arr_blur = np.array(img_blur, dtype=np.float32)
        
        # pixels darker than their local average by more than constant (12.0) are marked as text (0)
        constant = 12.0
        binary_arr = np.where(arr_orig < (arr_blur - constant), 0, 255).astype(np.uint8)
        img = Image.fromarray(binary_arr)
        
        # 5. Apply Median Filter to remove salt-and-pepper / binarization noise
        img = img.filter(ImageFilter.MedianFilter(size=3))
        
        # 6. Apply mild sharpening filter
        img = img.filter(ImageFilter.SHARPEN)
        
        # --- Run Tesseract OCR ---
        custom_config = r'--oem 3 --psm 3'
        text = pytesseract.image_to_string(img, config=custom_config)
        return text
    except Exception as e:
        raise RuntimeError(f"Tesseract OCR image extraction failed: {str(e)}")

def ocr_single_pdf_page(page_data: tuple) -> str:
    """
    Helper function to process a single PDF page image in a worker thread.
    """
    i, page, pdf_basename = page_data
    page_img_path = os.path.join(TEMP_DIR, f"page_{i}_{pdf_basename}.png")
    page.save(page_img_path, "PNG")
    try:
        page_text = extract_text_from_image(page_img_path)
        return page_text
    finally:
        if os.path.exists(page_img_path):
            os.remove(page_img_path)

def extract_text_from_pdf(pdf_path: str) -> str:
    """
    Attempts to extract text directly from a digital PDF using pypdf.
    If no readable text is found (e.g. scanned PDF), converts PDF pages to images
    and falls back to Tesseract OCR page-by-page in parallel.
    """
    # 1. Try native text extraction using pypdf first
    try:
        from pypdf import PdfReader
        reader = PdfReader(pdf_path)
        text = ""
        for page in reader.pages:
            page_text = page.extract_text()
            if page_text:
                text += page_text + "\n"
        
        # If we found substantial text content
        if len(text.strip()) > 50:
            logger.info("Successfully extracted text directly from native digital PDF using pypdf.")
            return text
    except Exception as pdf_err:
        logger.warning(f"Native digital PDF text extraction failed: {str(pdf_err)}. Falling back to page-by-page OCR.")

    # 2. Fall back to rasterizing pages and executing OCR in parallel
    logger.info("Converting PDF pages to images for OCR fallback processing...")
    try:
        import concurrent.futures
        # Check for system Poppler path if needed (e.g. if set in env)
        poppler_path = os.getenv("POPPLER_PATH", None)
        
        # Convert PDF to list of PIL Images
        pages = convert_from_path(pdf_path, poppler_path=poppler_path)
        pdf_basename = os.path.basename(pdf_path)
        
        logger.info(f"PDF has {len(pages)} pages. Processing OCR in parallel using ThreadPoolExecutor...")
        
        tasks = [(i, page, pdf_basename) for i, page in enumerate(pages)]
        
        # Run OCR in parallel using a ThreadPoolExecutor
        max_workers = min(4, len(pages)) if len(pages) > 0 else 1
        with concurrent.futures.ThreadPoolExecutor(max_workers=max_workers) as executor:
            # map guarantees the order of the results matches the order of the pages
            results = list(executor.map(ocr_single_pdf_page, tasks))
            
        return "\n\n--- Page Break ---\n\n".join(results)
    except Exception as e:
        raise RuntimeError(f"Failed to extract text from PDF via OCR fallback: {str(e)}")

def validate_file_signatures(file_path: str) -> bool:
    """
    Validates file headers (Magic Numbers) to ensure the file is indeed a valid
    PDF, PNG, or JPEG/JPG scan, preventing parser exploitation.
    """
    try:
        with open(file_path, "rb") as f:
            header = f.read(8)
            
        # PDF check (starts with b'%PDF')
        if header.startswith(b'%PDF'):
            return True
            
        # PNG check (starts with b'\x89PNG\r\n\x1a\n')
        if header.startswith(b'\x89PNG\r\n\x1a\n'):
            return True
            
        # JPEG check (starts with b'\xff\xd8\xff')
        if header.startswith(b'\xff\xd8\xff'):
            return True
            
        return False
    except Exception:
        return False

def run_ocr_pipeline(file_path: str, mime_type: str) -> str:
    """
    Downloads file, detects type, extracts text, and cleans up the downloaded file.
    """
    local_file = None
    try:
        local_file = download_storage_file(file_path)
        
        # Security validation check
        if not validate_file_signatures(local_file):
            logger.error(f"Security validation failed for file: {file_path}. Unsupported or malicious header bytes.")
            raise ValueError("File security verification failed: Unsupported file type or corrupt file headers.")
            
        if "pdf" in mime_type.lower() or local_file.endswith(".pdf"):
            text = extract_text_from_pdf(local_file)
        else:
            text = extract_text_from_image(local_file)
            
        return text
    finally:
        # Always cleanup the downloaded file
        if local_file and os.path.exists(local_file):
            os.remove(local_file)
