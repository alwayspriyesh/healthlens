import React, { useState } from "react";
import { useAuth } from "../hooks/useAuth";
import { 
  LayoutDashboard, 
  FileText, 
  LineChart, 
  MessageSquare, 
  LogOut, 
  HeartPulse,
  Menu,
  X,
  User as UserIcon,
  Database,
  Sparkles,
  ArrowUpRight,
  ShieldCheck
} from "lucide-react";
import { ReportUploader } from "../components/ReportUploader";
import { ReportHistory } from "../components/ReportHistory";
import { BiomarkerTrends } from "../components/BiomarkerTrends";
import { HealthAssistant } from "../components/HealthAssistant";
import { ProfileSettings } from "../components/ProfileSettings";
import { HealthMemory } from "../components/HealthMemory";
import { OnboardingIntake } from "../components/OnboardingIntake";

export const Dashboard: React.FC = () => {
  const { profile, user, signOut } = useAuth();
  const [activeTab, setActiveTab] = useState("timeline");
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [chatPreload, setChatPreload] = useState<string | null>(null);
  const [showIntakeRetake, setShowIntakeRetake] = useState(false);

  const navigation = [
    { id: "timeline", name: "Timeline & Upload", icon: FileText },
    { id: "history", name: "Report History", icon: LayoutDashboard },
    { id: "trends", name: "Biomarker Trends", icon: LineChart },
    { id: "chat", name: "Health Assistant", icon: MessageSquare },
    { id: "memory", name: "Health Memory", icon: Database },
    { id: "profile", name: "My Profile", icon: UserIcon },
  ];

  const pageMeta: Record<string, { eyebrow: string; title: string; description: string }> = {
    timeline: {
      eyebrow: "Capture",
      title: "Build your longitudinal health record.",
      description: "Upload new lab reports and steadily turn scattered files into a clean, searchable timeline.",
    },
    history: {
      eyebrow: "Review",
      title: "Inspect every report with more clarity.",
      description: "Revisit extracted biomarkers, summaries, and document status without digging through old files.",
    },
    trends: {
      eyebrow: "Trends",
      title: "See change over time, not just isolated numbers.",
      description: "Track biomarker movement in a calmer visual system built for patterns, not noise.",
    },
    chat: {
      eyebrow: "Guidance",
      title: "Ask better questions about your health data.",
      description: "Use the assistant to translate lab values into plain language and next-step conversations.",
    },
    memory: {
      eyebrow: "Memory",
      title: "Keep context across your health story.",
      description: "Surface persistent facts and patterns so the app becomes more useful with every report.",
    },
    profile: {
      eyebrow: "Profile",
      title: "Tune the experience around you.",
      description: "Update intake information and preferences so insights stay personal and relevant.",
    },
  };

  const activePage = pageMeta[activeTab] ?? pageMeta.timeline;
  const firstName = profile?.first_name || user?.email?.split("@")[0] || "there";
  const summaryItems = [
    { label: "Workspace", value: activePage.eyebrow, icon: Sparkles },
    { label: "Privacy", value: "Protected", icon: ShieldCheck },
    { label: "Focus", value: navigation.find((item) => item.id === activeTab)?.name ?? "Dashboard", icon: ArrowUpRight },
  ];

  const renderActiveContent = () => {
    switch (activeTab) {
      case "timeline":
        return (
          <ReportUploader onUploadSuccess={() => setActiveTab("history")} />
        );
      case "history":
        return (
          <ReportHistory 
            onAskMore={(name, value, unit) => {
              setChatPreload(`Tell me more about my ${name} result of ${value} ${unit}.`);
              setActiveTab("chat");
            }} 
          />
        );
      case "trends":
        return (
          <BiomarkerTrends />
        );
      case "chat":
        return (
          <HealthAssistant 
            preloadedPrompt={chatPreload} 
            onClearPreload={() => setChatPreload(null)} 
          />
        );
      case "profile":
        return (
          <ProfileSettings onRetakeIntake={() => setShowIntakeRetake(true)} />
        );
      case "memory":
        return (
          <HealthMemory />
        );
      default:
        return null;
    }
  };

  return (
    <div className="min-h-screen bg-transparent text-clinical-slate font-sans flex flex-col relative overflow-hidden">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[24rem] bg-[radial-gradient(circle_at_top,rgba(212,175,55,0.16),transparent_52%)]" />
      <div className="pointer-events-none absolute right-0 top-24 h-72 w-72 rounded-full bg-white/50 blur-3xl" />

      {/* Global Grain SVG Noise Layer */}
      <svg className="pointer-events-none fixed inset-0 z-50 h-full w-full opacity-[0.015]" xmlns="http://www.w3.org/2000/svg">
        <filter id="noiseFilter">
          <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="3" stitchTiles="stitch" />
        </filter>
        <rect width="100%" height="100%" filter="url(#noiseFilter)" />
      </svg>

      {/* Top Navigation Bar */}
      <header className="glass-topbar sticky top-0 z-40">
        <div className="max-w-6xl mx-auto px-4 h-20 flex items-center justify-between gap-4">
          {/* Brand Logo */}
          <div 
            className="flex items-center gap-3 text-gold-leaf text-xl font-bold tracking-tight font-heading cursor-pointer active:scale-[0.98]" 
            onClick={() => setActiveTab("timeline")}
          >
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white/90 border border-gold-border shadow-sm">
              <HeartPulse className="h-5 w-5 text-gold-leaf animate-pulse" />
            </div>
            <div className="flex flex-col">
              <span>HealthLens</span>
              <span className="text-[10px] font-mono uppercase tracking-[0.24em] text-gray-400">Personal clinical workspace</span>
            </div>
          </div>

          {/* Desktop Navigation Tabs */}
          <nav className="hidden md:flex items-center gap-2 rounded-full border border-gold-border/80 bg-white/60 p-1.5 shadow-sm">
            {navigation.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => setActiveTab(item.id)}
                  className={`pill-tab ${
                    isActive
                      ? "pill-tab-active"
                      : "pill-tab-idle"
                  }`}
                >
                  <Icon className="mr-2 h-4 w-4" />
                  {item.name}
                </button>
              );
            })}
          </nav>

          {/* User Details & Sign Out */}
          <div className="flex items-center gap-4">
            <div className="hidden sm:flex flex-col text-right">
              <span className="text-xs font-semibold text-clinical-slate">
                {profile?.first_name ? `${profile.first_name} ${profile.last_name}` : "User"}
              </span>
              <span className="text-[10px] text-gray-400 font-mono">
                {user?.email}
              </span>
            </div>
            
            <button
              onClick={signOut}
              className="p-2.5 bg-white/80 hover:bg-red-50 text-gray-400 hover:text-red-500 border border-gold-border rounded-2xl transition-all duration-200 active:scale-[0.95] shadow-sm"
              title="Sign Out"
            >
              <LogOut className="h-4 w-4" />
            </button>
            
            {/* Mobile Menu Toggle */}
            <button
              onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
              className="md:hidden p-2 text-clinical-slate hover:text-gold-leaf"
            >
              {mobileMenuOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Menu Panel */}
      {mobileMenuOpen && (
        <div className="md:hidden border-b border-gold-border bg-white/90 backdrop-blur-xl px-4 py-4 space-y-2">
          {navigation.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`flex items-center px-4 py-3 text-sm font-semibold rounded-2xl w-full transition-all ${
                  isActive ? "bg-gold-leaf/10 text-gold-leaf border border-gold-leaf/20" : "text-clinical-slate hover:bg-gray-50"
                }`}
              >
                <Icon className="mr-3 h-5 w-5" />
                {item.name}
              </button>
            );
          })}
          <button
            onClick={signOut}
            className="flex items-center px-3 py-2.5 text-sm font-semibold rounded-xl w-full text-red-500 hover:bg-red-50"
          >
            <LogOut className="mr-3 h-5 w-5" />
            Sign Out
          </button>
        </div>
      )}

      {/* Centered Main Viewport Area */}
      <main className="flex-1 w-full max-w-6xl mx-auto px-4 py-8 relative z-10">
        <section className="panel-card rounded-[2rem] p-6 md:p-8 mb-8 fade-up">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="max-w-2xl">
              <p className="section-kicker mb-3">Welcome back, {firstName}</p>
              <h1 className="text-3xl md:text-4xl font-heading font-bold text-[--color-stone-ink] tracking-tight leading-[1.08]">
                {activePage.title}
              </h1>
              <p className="mt-4 text-sm md:text-base text-[--color-stone-soft] leading-relaxed max-w-xl">
                {activePage.description}
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 min-w-full lg:min-w-[26rem]">
              {summaryItems.map((item) => {
                const Icon = item.icon;
                return (
                  <div key={item.label} className="panel-muted rounded-[1.5rem] p-4">
                    <div className="flex items-center justify-between mb-5">
                      <span className="text-[10px] font-mono uppercase tracking-[0.2em] text-gray-400">{item.label}</span>
                      <Icon className="h-4 w-4 text-gold-leaf" />
                    </div>
                    <p className="text-sm font-semibold text-[--color-stone-ink]">{item.value}</p>
                  </div>
                );
              })}
            </div>
          </div>
        </section>

        <div key={activeTab} className="fade-up">
          {renderActiveContent()}
        </div>
      </main>

      {/* Onboarding Intake Questionnaire Wizard Overlay */}
      {(showIntakeRetake || (!!profile && (!profile.intake_responses || !profile.intake_responses.diet))) && (
        <OnboardingIntake 
          onClose={() => setShowIntakeRetake(false)} 
          isRetake={showIntakeRetake} 
        />
      )}

      {/* Clean minimal footer */}
      <footer className="w-full text-center text-[10px] font-mono text-gray-400 py-6 border-t border-gold-border/80 bg-white/70 backdrop-blur-sm">
        <span>© 2026 HealthLens. All rights reserved. • This is educational information and not a medical diagnosis.</span>
      </footer>
    </div>
  );
};
