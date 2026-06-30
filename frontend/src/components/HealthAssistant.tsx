import React, { useState, useEffect, useRef } from "react";
import { useChat } from "../hooks/useChat";
import { MarkdownRenderer } from "./MarkdownRenderer";
import type { ChatMessage } from "../hooks/useChat";
import { 
  MessageSquare, 
  Send, 
  Plus, 
  Loader2, 
  User as UserIcon, 
  HeartPulse, 
  BookOpen,
  Trash2,
  Sparkles,
  ArrowRight
} from "lucide-react";
import { useAuth } from "../hooks/useAuth";
import { useBiomarkers } from "../hooks/useBiomarkers";

interface HealthAssistantProps {
  preloadedPrompt: string | null;
  onClearPreload: () => void;
}

export const HealthAssistant: React.FC<HealthAssistantProps> = ({ 
  preloadedPrompt, 
  onClearPreload 
}) => {
  const { useGetSessions, useGetMessages, useCreateSession, useSendMessage, useDeleteSession } = useChat();
  const { data: sessions, isLoading: sessionsLoading } = useGetSessions();
  const { profile } = useAuth();
  const { useGetBiomarkerSummary } = useBiomarkers();
  const { data: biomarkerSummary } = useGetBiomarkerSummary();
  
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const { data: messages, isLoading: messagesLoading } = useGetMessages(activeSessionId);
  
  const createSessionMutation = useCreateSession();
  const sendMessageMutation = useSendMessage();
  const deleteSessionMutation = useDeleteSession();
  
  const [inputMessage, setInputMessage] = useState("");
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [expandedSources, setExpandedSources] = useState<Record<string, boolean>>({});

  // Auto-scroll to bottom of messages
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, sendMessageMutation.isPending]);

  // Handle Ask More preloaded prompts automatically
  useEffect(() => {
    const triggerPreload = async () => {
      if (!preloadedPrompt) return;
      
      const prompt = preloadedPrompt;
      onClearPreload(); // Clear immediately to avoid double runs

      try {
        let targetSessionId = activeSessionId;
        
        // Create session if none is selected
        if (!targetSessionId) {
          const newSession = await createSessionMutation.mutateAsync("Deep Dive Analysis");
          targetSessionId = newSession.id;
          setActiveSessionId(newSession.id);
        }
        
        // Send the preloaded prompt
        await sendMessageMutation.mutateAsync({
          sessionId: targetSessionId,
          content: prompt
        });
      } catch (err) {
        console.error("Failed to process preloaded prompt:", err);
      }
    };

    triggerPreload();
  }, [preloadedPrompt, activeSessionId]);

  const handleCreateSession = async () => {
    try {
      const newSession = await createSessionMutation.mutateAsync("New Consultation");
      setActiveSessionId(newSession.id);
    } catch (err) {
      console.error("Failed to create session:", err);
    }
  };

  const handleDeleteSession = async (sessionId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    if (window.confirm("Are you sure you want to delete this consultation history?")) {
      try {
        await deleteSessionMutation.mutateAsync(sessionId);
        if (activeSessionId === sessionId) {
          setActiveSessionId(null);
        }
      } catch (err) {
        console.error("Failed to delete session:", err);
      }
    }
  };

  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputMessage.trim() || !activeSessionId) return;

    const messageContent = inputMessage;
    setInputMessage("");

    try {
      await sendMessageMutation.mutateAsync({
        sessionId: activeSessionId,
        content: messageContent
      });
    } catch (err) {
      console.error("Failed to send message:", err);
      setInputMessage(messageContent); // Restore on failure
    }
  };

  const handleSuggestionClick = async (text: string) => {
    let targetSessionId = activeSessionId;
    
    // Create new session if none is selected
    if (!targetSessionId) {
      try {
        const newSession = await createSessionMutation.mutateAsync("Health Tracking");
        targetSessionId = newSession.id;
        setActiveSessionId(newSession.id);
      } catch (err) {
        console.error("Failed to create session for suggestion:", err);
        return;
      }
    }

    try {
      await sendMessageMutation.mutateAsync({
        sessionId: targetSessionId,
        content: text
      });
    } catch (err) {
      console.error("Failed to send suggestion query:", err);
    }
  };

  const toggleSource = (msgId: string, idx: number) => {
    const key = `${msgId}-${idx}`;
    setExpandedSources(prev => ({
      ...prev,
      [key]: !prev[key]
    }));
  };

  const getSourceDetails = (sources: ChatMessage["sources"], msgId: string) => {
    if (!sources || sources.length === 0) return null;
    return (
      <div className="mt-4 pt-3 border-t border-gray-150 space-y-2">
        <span className="text-[9px] font-bold uppercase tracking-wider text-gray-400 flex items-center gap-1">
          <BookOpen className="h-3 w-3" /> Cited Sources (Click to expand):
        </span>
        <div className="flex flex-col gap-1.5">
          {sources.map((source, idx) => {
            const key = `${msgId}-${idx}`;
            const isExpanded = !!expandedSources[key];
            let label = "";
            let details = "";
            
            if (source.type === "report_excerpt") {
              label = "📄 Cited Report Excerpt";
              details = source.snippet || "No snippet detail available.";
            } else if (source.type === "medical_fact") {
              label = `📚 Clinical Reference: ${source.topic || "Fact"}`;
              details = source.content || "Clinical insight from knowledge database.";
            } else if (source.type === "biomarker_history" && source.biomarkers) {
              label = `📈 Historical Trend Timeline`;
              details = `References chronological history for: ${source.biomarkers.join(", ")}`;
            } else {
              return null;
            }

            return (
              <div key={idx} className="border border-gold-border rounded-lg overflow-hidden bg-gold-light/10">
                <button
                  type="button"
                  onClick={() => toggleSource(msgId, idx)}
                  className="w-full text-left px-3 py-1.5 text-[10px] font-semibold text-clinical-slate hover:bg-gold-leaf/5 hover:text-gold-leaf transition-all flex items-center justify-between cursor-pointer focus:outline-none"
                >
                  <span>{label}</span>
                  <span className="text-[9px] text-gray-400 font-mono">{isExpanded ? "Collapse ▲" : "Expand ▼"}</span>
                </button>
                {isExpanded && (
                  <div className="px-3 py-2 bg-white text-[10px] text-gray-500 border-t border-gold-border leading-relaxed font-mono whitespace-pre-wrap text-clinical-slate">
                    {details}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const handleExportPDF = () => {
    if (!messages || messages.length === 0) return;
    
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      alert("Please allow popups to export the consultation PDF.");
      return;
    }
    
    const sessionTitle = sessions?.find(s => s.id === activeSessionId)?.title || "HealthLens Consultation";
    const patientName = profile?.first_name ? `${profile.first_name} ${profile.last_name}` : "Patient";
    const dateStr = new Date().toLocaleDateString();

    let messagesHtml = "";
    messages.forEach((msg) => {
      const senderName = msg.sender === "user" ? patientName : "HealthLens AI Assistant";
      let cleanContent = msg.content;
      if (msg.sender === "assistant") {
        cleanContent = msg.content.replace("This is educational information and not a medical diagnosis.", "").trim();
      }
      
      const formattedContent = cleanContent
        .replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>")
        .replace(/\*(.*?)\*/g, "<em>$1</em>")
        .replace(/^- (.*?)$/gm, "<li>$1</li>")
        .replace(/\n/g, "<br/>");

      messagesHtml += `
        <div style="margin-bottom: 24px; padding-bottom: 16px; border-bottom: 1px solid #EFECE6; page-break-inside: avoid;">
          <div style="font-size: 10px; font-weight: bold; text-transform: uppercase; color: #D4AF37; font-family: monospace; margin-bottom: 6px;">
            ${senderName}
          </div>
          <div style="font-size: 12px; line-height: 1.6; color: #2A3439; font-family: sans-serif;">
            ${formattedContent}
          </div>
        </div>
      `;
    });

    printWindow.document.write(`
      <html>
        <head>
          <title>${sessionTitle}</title>
          <style>
            @media print {
              body { background: white; color: black; }
              .no-print { display: none; }
            }
            body {
              font-family: system-ui, -apple-system, sans-serif;
              padding: 40px;
              max-width: 800px;
              margin: 0 auto;
              background-color: #FAF9F6;
            }
            .header {
              border-bottom: 2px solid #D4AF37;
              padding-bottom: 20px;
              margin-bottom: 30px;
            }
            .title {
              font-size: 22px;
              font-weight: bold;
              color: #2A3439;
              margin: 0;
            }
            .meta {
              font-size: 11px;
              color: #71797E;
              margin-top: 8px;
              font-family: monospace;
            }
            .footer {
              margin-top: 40px;
              border-top: 1px solid #D4AF37;
              padding-top: 20px;
              font-size: 10px;
              color: #71797E;
              font-family: monospace;
              text-align: center;
            }
            .btn-print {
              background-color: #D4AF37;
              color: white;
              border: none;
              padding: 10px 20px;
              font-size: 12px;
              font-weight: bold;
              border-radius: 8px;
              cursor: pointer;
              margin-bottom: 20px;
            }
            .btn-print:hover {
              background-color: #B08D26;
            }
          </style>
        </head>
        <body>
          <div class="no-print" style="text-align: right;">
            <button class="btn-print" onclick="window.print()">Print / Save as PDF</button>
          </div>
          <div class="header">
            <div class="title">${sessionTitle}</div>
            <div class="meta">
              Patient: ${patientName} &nbsp;|&nbsp; Date: ${dateStr} &nbsp;|&nbsp; Generated by HealthLens AI
            </div>
          </div>
          <div class="content">
            ${messagesHtml}
          </div>
          <div class="footer">
            This is educational information and not a medical diagnosis. &copy; 2026 HealthLens.
          </div>
          <script>
            window.onload = function() {
              setTimeout(function() {
                window.print();
              }, 500);
            }
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  const handleExportDoctorGuide = () => {
    if (!messages || messages.length === 0) return;
    
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      alert("Please allow popups to export the Doctor Guide.");
      return;
    }
    
    const sessionTitle = sessions?.find(s => s.id === activeSessionId)?.title || "HealthLens Consultation";
    const patientName = profile?.first_name ? `${profile.first_name} ${profile.last_name}` : "Patient";
    const dobStr = profile?.date_of_birth ? new Date(profile.date_of_birth).toLocaleDateString() : "N/A";
    const genderStr = profile?.gender ? profile.gender.toUpperCase() : "N/A";
    const heightStr = profile?.height ? `${profile.height} cm` : "N/A";
    const bloodStr = profile?.blood_group ? profile.blood_group : "N/A";
    const dateStr = new Date().toLocaleDateString();

    // Intake responses formatting
    const intake = profile?.intake_responses || {};
    const goalsList = intake.primary_goals
      ? intake.primary_goals.map((g: string) => g.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase())).join(", ")
      : "None recorded";
    const dietType = intake.diet ? intake.diet.toUpperCase() : "N/A";
    const activity = intake.activity_level ? intake.activity_level.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase()) : "N/A";
    const sleep = intake.sleep_hours ? intake.sleep_hours.replace(/_/g, " ") : "N/A";
    const habits = intake.tobacco_alcohol ? intake.tobacco_alcohol.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase()) : "N/A";
    const familyRisk = intake.family_history
      ? intake.family_history.map((h: string) => h.replace(/_/g, " ").replace(/\b\w/g, c => c.toUpperCase())).join(", ")
      : "None recorded";

    // Filter abnormal biomarkers
    const abnormalBiomarkers = biomarkerSummary
      ? biomarkerSummary.filter(b => b.status === "high" || b.status === "low")
      : [];
    let abnormalHtml = "";
    if (abnormalBiomarkers.length > 0) {
      abnormalBiomarkers.forEach(b => {
        abnormalHtml += `
          <tr style="border-bottom: 1px solid #EFECE6;">
            <td style="padding: 8px 0; font-size: 11px; font-weight: bold; color: #2A3439;">${b.name}</td>
            <td style="padding: 8px 0; font-size: 11px; color: ${b.status === "high" ? "#DC143C" : "#191970"}; font-weight: bold;">
              ${b.value} ${b.unit} (${b.status.toUpperCase()})
            </td>
            <td style="padding: 8px 0; font-size: 11px; color: #71797E;">${b.reference_range || "N/A"}</td>
            <td style="padding: 8px 0; font-size: 11px; color: #71797E;">${new Date(b.recorded_at).toLocaleDateString()}</td>
          </tr>
        `;
      });
    } else {
      abnormalHtml = `<tr><td colspan="4" style="padding: 8px 0; font-size: 11px; font-style: italic; color: #71797E;">No out-of-range biomarkers detected in database memory.</td></tr>`;
    }

    // Extract user questions from messages (questions ending with "?")
    const userQuestions = messages
      .filter(m => m.sender === "user" && m.content.trim().endsWith("?"))
      .map(m => m.content.trim());
    let questionsHtml = "";
    if (userQuestions.length > 0) {
      const uniqueQuestions = Array.from(new Set(userQuestions)).slice(0, 5);
      uniqueQuestions.forEach((q, idx) => {
        questionsHtml += `<li style="margin-bottom: 6px; font-size: 11px; color: #2A3439;"><strong>Q${idx + 1}:</strong> ${q}</li>`;
      });
    } else {
      questionsHtml = `<li style="font-size: 11px; color: #71797E; font-style: italic;">No specific questions flagged during consultation.</li>`;
    }
    printWindow.document.write(`
      <html>
        <head>
          <title>Clinical Discussion Guide - ${patientName}</title>
          <style>
            @media print {
              body { background: white; color: black; }
              .no-print { display: none; }
            }
            body {
              font-family: system-ui, -apple-system, sans-serif;
              padding: 30px;
              max-width: 800px;
              margin: 0 auto;
              background-color: #FAF9F6;
            }
            .header {
              border-bottom: 3px double #D4AF37;
              padding-bottom: 12px;
              margin-bottom: 24px;
            }
            .title {
              font-size: 20px;
              font-weight: bold;
              color: #2A3439;
              text-transform: uppercase;
              letter-spacing: 0.5px;
            }
            .subtitle {
              font-size: 10px;
              color: #D4AF37;
              font-weight: bold;
              margin-top: 4px;
              letter-spacing: 1px;
              text-transform: uppercase;
            }
            .section-title {
              font-size: 12px;
              font-weight: bold;
              color: #2A3439;
              text-transform: uppercase;
              border-bottom: 1px solid #D4AF37;
              padding-bottom: 4px;
              margin-top: 24px;
              margin-bottom: 12px;
              letter-spacing: 0.5px;
            }
            .grid-meta {
              display: grid;
              grid-template-cols: 1fr 1fr;
              gap: 12px;
              font-size: 11px;
              line-height: 1.5;
            }
            .meta-block {
              background: white;
              border: 1px solid #EFECE6;
              padding: 10px;
              border-radius: 8px;
            }
            table {
              width: 100%;
              border-collapse: collapse;
              text-align: left;
            }
            th {
              border-bottom: 2px solid #EFECE6;
              font-size: 10px;
              text-transform: uppercase;
              color: #71797E;
              padding-bottom: 6px;
            }
            .physician-notes {
              margin-top: 30px;
              border: 1px dashed #D4AF37;
              border-radius: 8px;
              padding: 15px;
              background: #fff;
              min-height: 100px;
            }
            .note-line {
              border-bottom: 1px solid #EFECE6;
              height: 24px;
              margin-bottom: 6px;
            }
            .sign-off {
              margin-top: 40px;
              display: flex;
              justify-content: space-between;
              font-size: 11px;
              color: #2A3439;
            }
            .btn-print {
              background-color: #D4AF37;
              color: white;
              border: none;
              padding: 10px 20px;
              font-size: 11px;
              font-weight: bold;
              border-radius: 8px;
              cursor: pointer;
              margin-bottom: 20px;
              text-transform: uppercase;
              letter-spacing: 0.5px;
            }
          </style>
        </head>
        <body>
          <div class="no-print" style="text-align: right;">
            <button class="btn-print" onclick="window.print()">Print Guide</button>
          </div>
          <div class="header">
            <div style="display: flex; justify-content: space-between; align-items: flex-end;">
              <div>
                <div class="title">Clinical Discussion Guide</div>
                <div class="subtitle">Patient Intake & Action Briefing</div>
              </div>
              <div style="font-size: 10px; font-family: monospace; color: #71797E; text-align: right;">
                Date: ${dateStr}<br/>
                ID: ${profile?.id?.slice(0, 8) || "N/A"}
              </div>
            </div>
          </div>

          <div class="grid-meta">
            <div class="meta-block">
              <span style="font-weight: bold; color: #D4AF37; font-size: 10px; text-transform: uppercase;">Demographics & Metrics</span>
              <div style="margin-top: 6px; color: #2A3439;">
                <strong>Name:</strong> ${patientName}<br/>
                <strong>DOB:</strong> ${dobStr}<br/>
                <strong>Biological Sex:</strong> ${genderStr}<br/>
                <strong>Height:</strong> ${heightStr} &nbsp;|&nbsp; <strong>Blood Group:</strong> ${bloodStr}
              </div>
            </div>
            <div class="meta-block">
              <span style="font-weight: bold; color: #D4AF37; font-size: 10px; text-transform: uppercase;">Lifestyle Profile</span>
              <div style="margin-top: 6px; color: #2A3439;">
                <strong>Primary Goals:</strong> ${goalsList}<br/>
                <strong>Diet:</strong> ${dietType} &nbsp;|&nbsp; <strong>Activity:</strong> ${activity}<br/>
                <strong>Sleep:</strong> ${sleep} &nbsp;|&nbsp; <strong>Tobacco/Alcohol:</strong> ${habits}<br/>
                <strong>Family History Risk:</strong> ${familyRisk}
              </div>
            </div>
          </div>

          <div class="section-title">Critical Biomarkers (Out of Range)</div>
          <table>
            <thead>
              <tr>
                <th>Biomarker</th>
                <th>Recorded Value</th>
                <th>Reference Range</th>
                <th>Recorded Date</th>
              </tr>
            </thead>
            <tbody>
              ${abnormalHtml}
            </tbody>
          </table>

          <div class="section-title">Patient Consultation Questions</div>
          <ul style="padding-left: 20px; margin-top: 8px;">
            ${questionsHtml}
          </ul>

          <div class="section-title">Physician Notes & Clinical Directives</div>
          <div class="physician-notes">
            <div class="note-line"></div>
            <div class="note-line"></div>
            <div class="note-line"></div>
            <div class="note-line"></div>
          </div>

          <div class="sign-off">
            <div>
              <div style="border-top: 1px solid #2A3439; width: 200px; margin-top: 30px; text-align: center; padding-top: 4px;">
                Physician Signature
              </div>
            </div>
            <div>
              <div style="border-top: 1px solid #2A3439; width: 120px; margin-top: 30px; text-align: center; padding-top: 4px;">
                Date
              </div>
            </div>
          </div>

          <div style="margin-top: 50px; border-top: 1px solid #EFECE6; padding-top: 10px; font-size: 9px; font-family: monospace; color: #71797E; text-align: center;">
            This clinical brief summarizes self-reported onboarding intake responses and structured biomarker values parsed from patient records. It is designed to facilitate clinical discussion and is not a stand-alone diagnostic report. &copy; 2026 HealthLens.
          </div>

          <script>
            window.onload = function() {
              setTimeout(function() {
                window.print();
              }, 500);
            }
          </script>
        </body>
      </html>
    `);
    printWindow.document.close();
  };

  const suggestions = [
    {
      title: "Review Cholesterol",
      desc: "Analyze my LDL trends and cardiovascular profile.",
      prompt: "Can you review my latest cholesterol levels and summarize my cardiovascular health markers?"
    },
    {
      title: "Vitamin D Insights",
      desc: "How can I improve my Vitamin D levels?",
      prompt: "What are my Vitamin D trend levels, and what diet/lifestyle actions support them?"
    },
    {
      title: "Explain HbA1c",
      desc: "Check my blood sugar and metabolic markers.",
      prompt: "What is my HbA1c baseline and what do these blood sugar values imply?"
    },
    {
      title: "Health Tracker Plan",
      desc: "Create a biomarker monitoring schedule.",
      prompt: "I want to set up a personalized biomarker tracking schedule. What markers should I monitor regularly?"
    }
  ];

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch h-[78vh] fade-in">
      {/* Session Navigation panel - 3 cols */}
      <aside className="lg:col-span-3 bg-white rounded-3xl border border-gold-border shadow-md p-4 flex flex-col justify-between max-h-[78vh] overflow-hidden">
        <div className="space-y-4 overflow-hidden flex flex-col flex-grow">
          <button
            onClick={handleCreateSession}
            disabled={createSessionMutation.isPending}
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 bg-gold-leaf hover:bg-gold-muted text-white rounded-xl text-xs font-bold uppercase tracking-wider shadow-sm transition-all active:scale-[0.97] disabled:opacity-50 shrink-0"
          >
            {createSessionMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin text-white" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            New Consultation
          </button>
          
          <div className="h-px bg-gray-150 shrink-0"></div>
          
          <h3 className="text-[10px] font-bold uppercase tracking-wider text-gray-400 px-1 shrink-0">Conversations</h3>
          
          <div className="flex-grow overflow-y-auto space-y-1.5 pr-1">
            {sessionsLoading ? (
              <div className="flex justify-center py-6">
                <Loader2 className="h-5 w-5 animate-spin text-gold-leaf" />
              </div>
            ) : sessions && sessions.length > 0 ? (
              sessions.map((session) => (
                <div
                  key={session.id}
                  className={`group flex items-center justify-between rounded-xl border transition-all ${
                    activeSessionId === session.id
                      ? "border-gold-leaf bg-gold-leaf/5 text-gold-leaf shadow-sm"
                      : "border-transparent text-clinical-slate hover:bg-gold-leaf/5 hover:text-gold-leaf"
                  }`}
                >
                  <button
                    onClick={() => setActiveSessionId(session.id)}
                    className="flex-grow text-left px-3 py-2.5 text-xs font-semibold truncate"
                  >
                    {session.title}
                  </button>
                  <button
                    onClick={(e) => handleDeleteSession(session.id, e)}
                    className="p-2 mr-1 text-gray-400 hover:text-red-500 rounded-lg opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                    title="Delete Conversation"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))
            ) : (
              <p className="text-xs text-gray-400 text-center py-6 font-serif italic">No previous consults.</p>
            )}
          </div>
        </div>
      </aside>

      {/* Message Chat viewport - 9 cols */}
      <main className="lg:col-span-9 bg-white rounded-3xl border border-gold-border shadow-md flex flex-col justify-between overflow-hidden max-h-[78vh]">
        {activeSessionId ? (
          <div className="flex flex-col h-full overflow-hidden justify-between">
            {/* Session Header */}
            <div className="px-6 py-4 border-b border-gray-150 flex items-center justify-between shrink-0 bg-white">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-clinical-slate">{sessions?.find(s => s.id === activeSessionId)?.title || "Consultation"}</h3>
                <p className="text-[10px] text-gray-400 font-mono">Conversational health intelligence timeline</p>
              </div>
              {messages && messages.length > 0 && (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleExportDoctorGuide}
                    className="px-3.5 py-1.5 border border-gold-border hover:border-gold-leaf text-gold-leaf hover:bg-gold-leaf/5 rounded-xl text-[10px] font-bold uppercase tracking-wider transition-all active:scale-[0.97] cursor-pointer focus:outline-none"
                  >
                    Doctor Guide
                  </button>
                  <button
                    type="button"
                    onClick={handleExportPDF}
                    className="px-3.5 py-1.5 border border-gold-border hover:border-gold-leaf text-gold-leaf hover:bg-gold-leaf/5 rounded-xl text-[10px] font-bold uppercase tracking-wider transition-all active:scale-[0.97] cursor-pointer focus:outline-none"
                  >
                    Export PDF
                  </button>
                </div>
              )}
            </div>
            {/* Chat Messages Log */}
            <div className="flex-1 overflow-y-auto p-6 space-y-6 bg-[#FAF9F6]/50">
              {messagesLoading ? (
                <div className="flex flex-col justify-center items-center py-20">
                  <Loader2 className="h-6 w-6 text-gold-leaf animate-spin mb-2" />
                  <p className="text-xs text-gray-400">Loading conversation history...</p>
                </div>
              ) : messages && messages.length > 0 ? (
                messages.map((msg) => {
                  const isUser = msg.sender === "user";
                  // Extract disclaimer at the end
                  const isDisclaimer = msg.content.includes("This is educational information");
                  let cleanedContent = msg.content;
                  if (isDisclaimer) {
                    cleanedContent = msg.content.replace("This is educational information and not a medical diagnosis.", "").trim();
                  }

                  return (
                    <div
                      key={msg.id}
                      className={`flex gap-3 max-w-[85%] ${
                        isUser ? "ml-auto flex-row-reverse" : "mr-auto"
                      }`}
                    >
                      {/* Avatar */}
                      <div className={`h-8 w-8 rounded-full shrink-0 flex items-center justify-center text-xs font-bold border ${
                        isUser 
                          ? "bg-gold-leaf border-gold-leaf text-white" 
                          : "bg-white border-gray-150 text-gold-leaf"
                      }`}>
                        {isUser ? <UserIcon className="h-3.5 w-3.5" /> : <HeartPulse className="h-3.5 w-3.5" />}
                      </div>

                      {/* Content Block */}
                      <div className={`p-4 rounded-2xl border ${
                        isUser
                          ? "bg-gold-leaf text-white border-gold-leaf shadow-sm rounded-tr-none font-semibold"
                          : "bg-white border-gray-150 rounded-tl-none text-clinical-slate shadow-sm"
                      }`}>
                        <div className="text-xs leading-relaxed">
                          {isUser ? (
                            <p className="whitespace-pre-wrap">{cleanedContent}</p>
                          ) : (
                            <MarkdownRenderer content={cleanedContent} />
                          )}
                        </div>
                        
                        {/* Dimmed disclaimer at the bottom of the reply */}
                        {!isUser && isDisclaimer && (
                          <div className="mt-3 pt-2 border-t border-gray-100 text-[10px] text-gray-400 font-mono italic">
                            This is educational information and not a medical diagnosis.
                          </div>
                        )}

                        {/* Citation tag pill */}
                        {!isUser && getSourceDetails(msg.sources, msg.id)}
                      </div>
                    </div>
                  );
                })
              ) : (
                /* ChatGPT-like welcome screen with prompt cards */
                <div className="h-full flex flex-col justify-center max-w-2xl mx-auto py-10 space-y-8">
                  <div className="text-center space-y-2">
                    <div className="inline-flex p-3 bg-gold-leaf/10 text-gold-leaf rounded-3xl border border-gold-leaf/25 mb-2">
                      <Sparkles className="h-6 w-6" />
                    </div>
                    <h2 className="text-2xl font-heading font-bold text-gray-900 tracking-tight">
                      HealthLens AI Coach
                    </h2>
                    <p className="text-xs text-gray-500 font-serif italic max-w-md mx-auto">
                      "I am your personalized health coach. Ask me to review trends, catalog symptoms, or help monitor your baseline wellness."
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {suggestions.map((sug, idx) => (
                      <button
                        key={idx}
                        onClick={() => handleSuggestionClick(sug.prompt)}
                        className="text-left p-4 bg-white border border-[#EBEAE5] rounded-2xl shadow-xs hover:border-gold-leaf hover:bg-gold-leaf/5 transition-all group duration-200 font-sans cursor-pointer"
                      >
                        <p className="text-xs font-bold text-gray-900 group-hover:text-gold-leaf transition-colors flex items-center justify-between">
                          {sug.title}
                          <ArrowRight className="h-3.5 w-3.5 text-gray-400 opacity-0 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
                        </p>
                        <p className="text-[11px] text-gray-500 mt-1 leading-normal">
                          {sug.desc}
                        </p>
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Message Generating Loader */}
              {sendMessageMutation.isPending && (
                <div className="flex gap-3 max-w-[85%] mr-auto fade-in">
                  <div className="h-8 w-8 rounded-full bg-white border border-gray-150 text-gold-leaf flex items-center justify-center shrink-0">
                    <Loader2 className="h-4 w-4 animate-spin text-gold-leaf" />
                  </div>
                  <div className="p-4 bg-white border border-gray-150 rounded-2xl rounded-tl-none shadow-sm text-clinical-slate flex items-center gap-2">
                    <span className="text-xs text-gray-400 font-semibold animate-pulse">Retrieving RAG insights and reviewing timeline...</span>
                  </div>
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {/* Input form */}
            <div className="border-t border-gray-150 bg-white p-4 space-y-2">
              <form onSubmit={handleSendMessage} className="flex items-center gap-3">
                <input
                  type="text"
                  placeholder="Ask your health coach about report biomarkers, symptoms, or tracking goals..."
                  value={inputMessage}
                  onChange={(e) => setInputMessage(e.target.value)}
                  disabled={sendMessageMutation.isPending}
                  className="flex-grow px-4 py-3 border border-gray-200 rounded-xl text-xs focus:outline-none focus:ring-1 focus:ring-gold-leaf text-clinical-slate bg-white focus:border-gold-leaf font-medium"
                />
                <button
                  type="submit"
                  disabled={!inputMessage.trim() || sendMessageMutation.isPending}
                  className="p-3 bg-gold-leaf hover:bg-gold-muted text-white rounded-xl shadow-sm transition-all active:scale-[0.97] disabled:opacity-40 cursor-pointer"
                >
                  <Send className="h-4 w-4" />
                </button>
              </form>
              <p className="text-[9px] text-center text-gray-400 font-mono tracking-tight">
                HealthLens AI provides educational information and not a medical diagnosis.
              </p>
            </div>
          </div>
        ) : (
          /* Empty Active Consultation State */
          <div className="text-center py-24 px-8 flex flex-col justify-center items-center h-full max-w-md mx-auto">
            <MessageSquare className="h-16 w-16 text-gray-300 mb-4" />
            <h3 className="text-lg font-heading font-bold text-clinical-slate">Personalized AI Health Consultation</h3>
            <p className="text-xs text-gray-400 mt-1.5 mb-6 leading-relaxed">
              Create a new conversation session to begin charting goals, checking symptoms, or analyzing chronological blood panels.
            </p>
            <button
              onClick={handleCreateSession}
              className="px-5 py-2.5 bg-gold-leaf hover:bg-gold-muted text-white rounded-xl text-xs font-bold uppercase tracking-wider shadow-sm transition-all active:scale-[0.97] cursor-pointer"
            >
              Start Consultation
            </button>
          </div>
        )}
      </main>
    </div>
  );
};
