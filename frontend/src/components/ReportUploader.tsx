import React, { useState, useRef } from "react";
import { useAuth } from "../hooks/useAuth";
import { supabase } from "../services/supabase";
import { api } from "../services/api";
import { UploadCloud, Calendar, AlertCircle, CheckCircle2, Loader2 } from "lucide-react";

interface ReportUploaderProps {
  onUploadSuccess: () => void;
}

export const ReportUploader: React.FC<ReportUploaderProps> = ({ onUploadSuccess }) => {
  const { user } = useAuth();
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const [file, setFile] = useState<File | null>(null);
  const [recordedAt, setRecordedAt] = useState<string>(
    new Date().toISOString().split("T")[0] // Default to today
  );
  
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      setFile(e.dataTransfer.files[0]);
      setError(null);
      setSuccess(null);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      setFile(e.target.files[0]);
      setError(null);
      setSuccess(null);
    }
  };

  const triggerFileSelect = () => {
    fileInputRef.current?.click();
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || !user) return;

    setUploading(true);
    setError(null);
    setSuccess(null);

    try {
      const fileExt = file.name.split(".").pop();
      const uniqueId = crypto.randomUUID();
      const filePath = `${user.id}/${uniqueId}.${fileExt}`;

      // 1. Upload the file to the private 'reports' Supabase Storage bucket
      const { error: storageError } = await supabase.storage
        .from("reports")
        .upload(filePath, file);

      if (storageError) {
        throw new Error(`Storage upload failed: ${storageError.message}`);
      }

      // 2. Call our backend API to log the report and kick off OCR parsing
      await api.post("/reports", {
        file_path: filePath,
        file_name: file.name,
        mime_type: file.type || "application/octet-stream",
        recorded_at: recordedAt
      });

      setSuccess("Report uploaded successfully! Processing and OCR analysis started.");
      setFile(null);
      
      // Notify parent component to reload listings
      setTimeout(() => {
        onUploadSuccess();
        setSuccess(null);
      }, 2000);
    } catch (err: any) {
      setError(err.message || "Failed to process and upload document.");
      console.error("Upload error details:", err);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="bg-white p-8 md:p-10 rounded-3xl border border-gold-border shadow-md fade-in max-w-2xl mx-auto">
      <h2 className="text-2xl font-heading font-bold text-gray-900 mb-1">
        Start Your Health Timeline
      </h2>
      <p className="text-xs text-gray-500 font-serif italic mb-8">
        "Upload a clinical scan, lab report, or PDF to extract and catalog biomarkers."
      </p>

      <form onSubmit={handleUpload} className="space-y-6">
        {error && (
          <div className="p-4 bg-red-50 border border-red-200 text-red-700 text-xs rounded-2xl flex items-start gap-2.5">
            <AlertCircle className="h-5 w-5 shrink-0 mt-0.5 text-red-500" />
            <span>{error}</span>
          </div>
        )}

        {success && (
          <div className="p-4 bg-gold-leaf/5 border border-gold-leaf/20 text-clinical-blue-dark text-xs rounded-2xl flex items-start gap-2.5">
            <CheckCircle2 className="h-5 w-5 shrink-0 mt-0.5 text-gold-leaf" />
            <span>{success}</span>
          </div>
        )}

        {/* Drag and Drop Zone */}
        <div
          onDragOver={handleDragOver}
          onDrop={handleDrop}
          onClick={triggerFileSelect}
          className={`border-2 border-dashed rounded-2xl p-12 text-center transition-all duration-300 cursor-pointer ${
            file
              ? "border-gold-leaf bg-gold-leaf/5 shadow-xs"
              : "border-gray-200 hover:border-gold-leaf bg-gold-light/40 hover:bg-white"
          }`}
        >
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept=".pdf,.png,.jpg,.jpeg"
            className="hidden"
          />
          <UploadCloud className={`h-12 w-12 mx-auto mb-4 transition-transform duration-300 ${file ? "text-gold-leaf scale-110" : "text-gray-400 hover:scale-105"}`} />
          {file ? (
            <div className="space-y-1.5">
              <p className="text-sm font-semibold text-clinical-slate truncate max-w-md mx-auto">
                {file.name}
              </p>
              <p className="text-xs text-gray-400 font-mono">
                {(file.size / (1024 * 1024)).toFixed(2)} MB • Ready to analyze
              </p>
            </div>
          ) : (
            <div className="space-y-1">
              <p className="text-sm font-semibold text-clinical-slate">
                Select a file or drag and drop
              </p>
              <p className="text-xs text-gray-400">
                Supports PDF, PNG, or JPG up to 10MB
              </p>
            </div>
          )}
        </div>

        {/* Date Selector */}
        {file && (
          <div className="bg-gold-light/40 p-5 rounded-2xl border border-gold-border flex flex-col sm:flex-row sm:items-center justify-between gap-4 fade-in">
            <div className="flex items-center gap-3 text-clinical-slate">
              <Calendar className="h-5 w-5 text-gold-leaf" />
              <div>
                <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">Report Date</p>
                <p className="text-[10px] text-gray-400">Date this blood test was actually performed</p>
              </div>
            </div>
            <input
              type="date"
              required
              value={recordedAt}
              onChange={(e) => setRecordedAt(e.target.value)}
              className="px-3.5 py-2 border border-gray-200 rounded-xl text-xs bg-white focus:outline-none focus:ring-1 focus:ring-gold-leaf text-clinical-slate font-mono"
            />
          </div>
        )}

        {/* Submit Action */}
        {file && (
          <button
            type="submit"
            disabled={uploading}
            className="w-full flex justify-center py-3.5 px-4 border border-transparent rounded-2xl shadow-sm text-sm font-bold text-white bg-gold-leaf hover:bg-gold-muted focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gold-leaf transition-all duration-200 active:scale-[0.97] disabled:opacity-50"
          >
            {uploading ? (
              <div className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Uploading and extracting text...</span>
              </div>
            ) : (
              "Extract Biomarkers"
            )}
          </button>
        )}
      </form>
    </div>
  );
};
