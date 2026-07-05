import React, { useState, useEffect } from 'react';
import { 
  Search, 
  Calendar, 
  Mail, 
  Trash2, 
  Play, 
  Power, 
  CheckCircle2, 
  AlertTriangle, 
  FileText, 
  ChevronRight, 
  Loader2, 
  RefreshCw, 
  Download, 
  ExternalLink, 
  Sparkles, 
  Copy, 
  PlusCircle,
  Brain,
  Edit,
  X
} from 'lucide-react';

// API TypeScript Types
interface Task {
  id: number;
  query: string;
  llm_choice: string;
  email: string;
  cron_expression: string;
  is_active: boolean;
  created_at: string;
  last_run_at: string | null;
  next_run_at: string | null;
}

interface Source {
  title: string;
  url: string;
}

interface Report {
  id: number;
  task_id: number | null;
  query: string;
  llm_choice: string;
  thinking_markdown: string | null;
  report_markdown: string;
  sources: Source[];
  sent_to_email: string;
  status: string; // 'success', 'warning', 'error'
  error_message: string | null;
  created_at: string;
}

interface Toast {
  message: string;
  type: 'success' | 'error' | 'info';
  id: number;
}

export default function App() {
  // Navigation & States
  const [tasks, setTasks] = useState<Task[]>([]);
  const [reports, setReports] = useState<Report[]>([]);
  const [selectedReport, setSelectedReport] = useState<Report | null>(null);
  const [selectedReportIds, setSelectedReportIds] = useState<number[]>([]);
  
  // Loading states
  const [loadingTasks, setLoadingTasks] = useState(false);
  const [loadingReports, setLoadingReports] = useState(false);
  const [submittingSearch, setSubmittingSearch] = useState(false);
  const [submittingTask, setSubmittingTask] = useState(false);
  const [actionTaskId, setActionTaskId] = useState<number | null>(null);
  
  // Form states
  const [query, setQuery] = useState('');
  const [llmChoice, setLlmChoice] = useState('gemini-medium');
  const [email, setEmail] = useState('');

  // Scheduler Configuration states
  const [periodicityPreset, setPeriodicityPreset] = useState('minutes'); // 'minutes', '3600', 'hours', 'weeks'
  const [minutesCount, setMinutesCount] = useState(5);
  const [hoursCount, setHoursCount] = useState(2);
  const [weeksCount, setWeeksCount] = useState(1);
  const [weeksDay, setWeeksDay] = useState('mon');
  const [weeksTime, setWeeksTime] = useState('09:00');

  // Edit Task Modal States
  const [editingTask, setEditingTask] = useState<Task | null>(null);
  const [editQuery, setEditQuery] = useState('');
  const [editLlmChoice, setEditLlmChoice] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPeriodPreset, setEditPeriodPreset] = useState('minutes');
  const [editMinutesCount, setEditMinutesCount] = useState(5);
  const [editHoursCount, setEditHoursCount] = useState(2);
  const [editWeeksCount, setEditWeeksCount] = useState(1);
  const [editWeeksDay, setEditWeeksDay] = useState('mon');
  const [editWeeksTime, setEditWeeksTime] = useState('09:00');

  // Accordion state for Chain of Thought
  const [showThinking, setShowThinking] = useState(true);

  // Toast notifications
  const [toasts, setToasts] = useState<Toast[]>([]);

  const addToast = (message: string, type: 'success' | 'error' | 'info' = 'info') => {
    const id = Date.now();
    setToasts((prev) => [...prev, { message, type, id }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  };

  // Fetch functions
  const fetchTasks = async () => {
    setLoadingTasks(true);
    try {
      const res = await fetch('/api/tasks');
      if (res.ok) {
        const data = await res.json();
        setTasks(data);
      } else {
        addToast('Impossible de charger le pipeline de recherche', 'error');
      }
    } catch (err) {
      addToast('Erreur lors du chargement du pipeline', 'error');
    } finally {
      setLoadingTasks(false);
    }
  };

  const fetchReports = async (selectFirst = false) => {
    setLoadingReports(true);
    try {
      const res = await fetch('/api/reports');
      if (res.ok) {
        const data = await res.json();
        setReports(data);
        if (selectFirst && data.length > 0) {
          setSelectedReport(data[0]);
        }
      } else {
        addToast("Impossible de charger l'historique des rapports", 'error');
      }
    } catch (err) {
      addToast("Erreur lors du chargement de l'historique", 'error');
    } finally {
      setLoadingReports(false);
    }
  };

  useEffect(() => {
    fetchTasks();
    fetchReports(true);

    const interval = setInterval(() => {
      fetchTasks();
      fetchReports();
    }, 10000);

    return () => clearInterval(interval);
  }, []);

  // Helpers for compiling periodicity expressions
  const compilePeriodicity = (preset: string, minutes: number, hours: number, weeks: number, day: string, time: string) => {
    if (preset === 'weeks') {
      return `weeks:${weeks}:${day}:${time}`;
    }
    if (preset === 'hours') {
      return `hours:${hours}`;
    }
    if (preset === 'minutes') {
      return `minutes:${minutes}`;
    }
    return preset;
  };

  // Decompile triggers to load into edit forms
  const decompilePeriodicity = (exp: string) => {
    if (exp.startsWith('weeks:')) {
      const parts = exp.split(':');
      return {
        preset: 'weeks',
        minutes: 5,
        hours: 2,
        weeks: parseInt(parts[1]) || 1,
        day: parts[2] || 'mon',
        time: parts[3] + ':' + (parts[4] || '00')
      };
    }
    if (exp.startsWith('hours:')) {
      const parts = exp.split(':');
      return {
        preset: 'hours',
        minutes: 5,
        hours: parseInt(parts[1]) || 2,
        weeks: 1,
        day: 'mon',
        time: '09:00'
      };
    }
    if (exp.startsWith('minutes:')) {
      const parts = exp.split(':');
      return {
        preset: 'minutes',
        minutes: parseInt(parts[1]) || 5,
        hours: 2,
        weeks: 1,
        day: 'mon',
        time: '09:00'
      };
    }
    if (exp === '60') {
      return {
        preset: 'minutes',
        minutes: 1,
        hours: 2,
        weeks: 1,
        day: 'mon',
        time: '09:00'
      };
    }
    return {
      preset: exp,
      minutes: 5,
      hours: 2,
      weeks: 1,
      day: 'mon',
      time: '09:00'
    };
  };

  // Run immediate search
  const handleImmediateSearch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) {
      addToast("Veuillez saisir une requête de recherche.", "error");
      return;
    }

    setSubmittingSearch(true);
    addToast("Lancement de la recherche web approfondie... (Peut prendre 15-30 secondes)", "info");
    
    try {
      const res = await fetch('/api/search/immediate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query,
          llm_choice: llmChoice,
          email: email.trim() ? email : null
        })
      });

      if (res.ok) {
        const data = await res.json();
        addToast("Recherche terminée et rapport généré !", "success");
        setReports((prev) => [data, ...prev]);
        setSelectedReport(data);
        setShowThinking(true);
      } else {
        const errData = await res.json();
        addToast(`Échec de la recherche : ${errData.detail || 'Erreur serveur'}`, "error");
      }
    } catch (err) {
      addToast("Erreur de connexion avec le serveur", "error");
    } finally {
      setSubmittingSearch(false);
    }
  };

  // Save sheet & Schedule task
  const handleSaveAndSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim()) {
      addToast("Veuillez saisir une requête de recherche.", "error");
      return;
    }
    if (!email.trim() || !email.includes('@')) {
      addToast("Veuillez saisir une adresse email valide pour la planification.", "error");
      return;
    }

    const scheduleExpression = compilePeriodicity(periodicityPreset, minutesCount, hoursCount, weeksCount, weeksDay, weeksTime);
    
    setSubmittingTask(true);
    try {
      const res = await fetch('/api/tasks', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query,
          llm_choice: llmChoice,
          email: email.trim(),
          cron_expression: scheduleExpression
        })
      });

      if (res.ok) {
        const data = await res.json();
        addToast("Fiche de recherche enregistrée et planifiée !", "success");
        setTasks((prev) => [data, ...prev]);
        setQuery('');
      } else {
        const errData = await res.json();
        addToast(`Échec de la planification : ${errData.detail || 'Erreur'}`, "error");
      }
    } catch (err) {
      addToast("Erreur de connexion lors de la planification", "error");
    } finally {
      setSubmittingTask(false);
    }
  };

  // Toggle Active Task
  const handleToggleTask = async (taskId: number) => {
    setActionTaskId(taskId);
    try {
      const res = await fetch(`/api/tasks/${taskId}/toggle`, { method: 'PUT' });
      if (res.ok) {
        const updated = await res.json();
        setTasks((prev) => prev.map((t) => (t.id === taskId ? updated : t)));
        addToast(
          updated.is_active 
            ? "Tâche activée dans le scheduler." 
            : "Tâche suspendue dans le scheduler.", 
          "info"
        );
      } else {
        addToast("Impossible de modifier le statut de la tâche.", "error");
      }
    } catch (err) {
      addToast("Erreur réseau.", "error");
    } finally {
      setActionTaskId(null);
    }
  };

  // Manual Trigger Run
  const handleRunTaskImmediately = async (taskId: number) => {
    setActionTaskId(taskId);
    try {
      const res = await fetch(`/api/tasks/${taskId}/run`, { method: 'POST' });
      if (res.ok) {
        addToast("Recherche en tâche de fond lancée !", "success");
      } else {
        addToast("Impossible de lancer la tâche.", "error");
      }
    } catch (err) {
      addToast("Erreur réseau.", "error");
    } finally {
      setActionTaskId(null);
    }
  };

  // Delete Task
  const handleDeleteTask = async (taskId: number) => {
    if (!confirm("Voulez-vous vraiment supprimer cette fiche du pipeline ?")) return;
    setActionTaskId(taskId);
    try {
      const res = await fetch(`/api/tasks/${taskId}`, { method: 'DELETE' });
      if (res.ok) {
        setTasks((prev) => prev.filter((t) => t.id !== taskId));
        addToast("Fiche supprimée du pipeline.", "success");
      } else {
        addToast("Impossible de supprimer la fiche.", "error");
      }
    } catch (err) {
      addToast("Erreur réseau.", "error");
    } finally {
      setActionTaskId(null);
    }
  };

  // Delete Report
  const handleDeleteReport = async (reportId: number) => {
    if (!confirm("Voulez-vous vraiment supprimer ce rapport de l'historique ?")) return;
    try {
      const res = await fetch(`/api/reports/${reportId}`, { method: 'DELETE' });
      if (res.ok) {
        setReports((prev) => prev.filter((r) => r.id !== reportId));
        if (selectedReport?.id === reportId) {
          setSelectedReport(null);
        }
        setSelectedReportIds((prev) => prev.filter((id) => id !== reportId));
        addToast("Rapport supprimé de l'historique.", "success");
      } else {
        addToast("Impossible de supprimer le rapport.", "error");
      }
    } catch (err) {
      addToast("Erreur réseau lors de la suppression du rapport", "error");
    }
  };

  // Batch Delete Reports
  const handleBatchDeleteReports = async () => {
    if (selectedReportIds.length === 0) return;
    if (!confirm(`Voulez-vous vraiment supprimer les ${selectedReportIds.length} rapports sélectionnés de l'historique ?`)) return;
    try {
      const res = await fetch('/api/reports/batch-delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: selectedReportIds })
      });
      if (res.ok) {
        setReports((prev) => prev.filter((r) => !selectedReportIds.includes(r.id)));
        if (selectedReport && selectedReportIds.includes(selectedReport.id)) {
          setSelectedReport(null);
        }
        setSelectedReportIds([]);
        addToast("Rapports sélectionnés supprimés avec succès.", "success");
      } else {
        addToast("Impossible de supprimer les rapports.", "error");
      }
    } catch (err) {
      addToast("Erreur réseau lors de la suppression multiple", "error");
    }
  };

  // Open Edit Modal
  const openEditModal = (task: Task) => {
    setEditingTask(task);
    setEditQuery(task.query);
    setEditLlmChoice(task.llm_choice);
    setEditEmail(task.email);
    
    const parsed = decompilePeriodicity(task.cron_expression);
    setEditPeriodPreset(parsed.preset);
    setEditMinutesCount(parsed.minutes);
    setEditHoursCount(parsed.hours);
    setEditWeeksCount(parsed.weeks);
    setEditWeeksDay(parsed.day);
    setEditWeeksTime(parsed.time);
  };

  // Save Edited Task
  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingTask) return;

    if (!editQuery.trim() || !editEmail.trim() || !editEmail.includes('@')) {
      addToast("Veuillez renseigner des paramètres de fiche valides.", "error");
      return;
    }

    const compiledExp = compilePeriodicity(editPeriodPreset, editMinutesCount, editHoursCount, editWeeksCount, editWeeksDay, editWeeksTime);
    setActionTaskId(editingTask.id);

    try {
      const res = await fetch(`/api/tasks/${editingTask.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          query: editQuery,
          llm_choice: editLlmChoice,
          email: editEmail.trim(),
          cron_expression: compiledExp
        })
      });

      if (res.ok) {
        const updated = await res.json();
        setTasks((prev) => prev.map((t) => (t.id === editingTask.id ? updated : t)));
        addToast("Fiche de recherche modifiée avec succès !", "success");
        setEditingTask(null);
      } else {
        const errData = await res.json();
        addToast(`Erreur : ${errData.detail || 'Paramètres invalides'}`, "error");
      }
    } catch (err) {
      addToast("Erreur de connexion lors de la modification", "error");
    } finally {
      setActionTaskId(null);
    }
  };

  // Text formatting helpers
  const formatTime = (isoString: string | null) => {
    if (!isoString) return 'Jamais';
    const date = new Date(isoString);
    return date.toLocaleString('fr-FR', {
      hour: '2-digit', minute: '2-digit', second: '2-digit',
      day: '2-digit', month: '2-digit', year: 'numeric'
    });
  };

  const getReadableSchedule = (cronExpression: string) => {
    if (cronExpression === '60') return '1 Minute';
    if (cronExpression === '3600') return '1 Heure';
    if (cronExpression === '86400') return '1 Jour';
    
    if (cronExpression.startsWith('minutes:')) {
      const minutes = cronExpression.split(':')[1];
      return `Toutes les ${minutes} minute(s)`;
    }
    
    if (cronExpression.startsWith('hours:')) {
      const hours = cronExpression.split(':')[1];
      return `Toutes les ${hours} heure(s)`;
    }
    
    if (cronExpression.startsWith('weeks:')) {
      const parts = cronExpression.split(':');
      const weeks = parts[1];
      const day = parts[2];
      const time = parts[3] + ':' + (parts[4] || '00');
      
      const dayNames: Record<string, string> = {
        mon: 'Lundi', tue: 'Mardi', wed: 'Mercredi', thu: 'Jeudi', fri: 'Vendredi', sat: 'Samedi', sun: 'Dimanche'
      };
      
      return `Toutes les ${weeks} semaine(s) le ${dayNames[day] || day} à ${time}`;
    }
    return `Cron (${cronExpression})`;
  };

  const getModelName = (choice: string) => {
    const names: Record<string, string> = {
      'gemini-medium': 'Gemini 3.5 Flash (Medium)',
      'gemini-high': 'Gemini 3.5 Flash (High)',
      'gemini-low': 'Gemini 3.5 Flash (Low)',
      'gemini-3.1-pro': 'Gemini 3.1 Pro',
      'minimax-m3': 'MiniMax M3'
    };
    return names[choice] || choice;
  };

  // Self-contained Markdown parser
  const renderMarkdown = (md: string | null) => {
    if (!md) return <p className="text-slate-400 italic">Aucun contenu.</p>;

    const lines = md.split('\n');
    const elements: React.ReactNode[] = [];
    
    let inList = false;
    let listItems: string[] = [];
    let inCodeBlock = false;
    let codeLines: string[] = [];

    const renderInlineFormatting = (text: string) => {
      let parts: (string | React.ReactNode)[] = [text];

      // Code blocks inside text `code`
      parts = parts.flatMap((part) => {
        if (typeof part !== 'string') return part;
        const regex = /`([^`]+)`/g;
        const result: (string | React.ReactNode)[] = [];
        let lastIndex = 0;
        let match;
        while ((match = regex.exec(part)) !== null) {
          if (match.index > lastIndex) {
            result.push(part.substring(lastIndex, match.index));
          }
          result.push(
            <code key={match.index} className="px-1.5 py-0.5 rounded bg-slate-800 text-pink-400 font-mono text-xs border border-slate-700">
              {match[1]}
            </code>
          );
          lastIndex = regex.lastIndex;
        }
        if (lastIndex < part.length) {
          result.push(part.substring(lastIndex));
        }
        return result;
      });

      // Bold text **text**
      parts = parts.flatMap((part) => {
        if (typeof part !== 'string') return part;
        const regex = /\*\*([^*]+)\*\*/g;
        const result: (string | React.ReactNode)[] = [];
        let lastIndex = 0;
        let match;
        while ((match = regex.exec(part)) !== null) {
          if (match.index > lastIndex) {
            result.push(part.substring(lastIndex, match.index));
          }
          result.push(<strong key={match.index} className="font-extrabold text-white">{match[1]}</strong>);
          lastIndex = regex.lastIndex;
        }
        if (lastIndex < part.length) {
          result.push(part.substring(lastIndex));
        }
        return result;
      });

      // Markdown links [text](url)
      parts = parts.flatMap((part) => {
        if (typeof part !== 'string') return part;
        const regex = /\[([^\]]+)\]\(([^)]+)\)/g;
        const result: (string | React.ReactNode)[] = [];
        let lastIndex = 0;
        let match;
        while ((match = regex.exec(part)) !== null) {
          if (match.index > lastIndex) {
            result.push(part.substring(lastIndex, match.index));
          }
          result.push(
            <a 
              key={match.index} 
              href={match[2]} 
              target="_blank" 
              rel="noopener noreferrer" 
              className="text-violet-400 hover:text-violet-300 underline font-medium inline-flex items-center gap-0.5"
            >
              {match[1]} <ExternalLink size={11} className="inline" />
            </a>
          );
          lastIndex = regex.lastIndex;
        }
        if (lastIndex < part.length) {
          result.push(part.substring(lastIndex));
        }
        return result;
      });

      return parts;
    };

    const flushList = (key: number) => {
      if (listItems.length > 0) {
        elements.push(
          <ul key={`list-${key}`} className="list-disc pl-6 mb-4 space-y-2 text-slate-300">
            {listItems.map((item, idx) => (
              <li key={idx} className="leading-relaxed text-sm">{renderInlineFormatting(item)}</li>
            ))}
          </ul>
        );
        listItems = [];
        inList = false;
      }
    };

    const flushCodeBlock = (key: number) => {
      if (codeLines.length > 0) {
        elements.push(
          <pre key={`code-${key}`} className="p-4 bg-slate-950/80 border border-slate-800 rounded-xl overflow-x-auto mb-4 font-mono text-xs text-purple-200">
            <code>{codeLines.join('\n')}</code>
          </pre>
        );
        codeLines = [];
        inCodeBlock = false;
      }
    };

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];

      if (line.startsWith('```')) {
        if (inCodeBlock) {
          flushCodeBlock(i);
        } else {
          flushList(i);
          inCodeBlock = true;
        }
        continue;
      }

      if (inCodeBlock) {
        codeLines.push(line);
        continue;
      }

      if (line.startsWith('- ') || line.startsWith('* ')) {
        inList = true;
        listItems.push(line.substring(2));
        continue;
      } else if (inList) {
        flushList(i);
      }

      // Headings
      if (line.startsWith('# ')) {
        elements.push(
          <h1 key={i} className="text-xl md:text-2xl font-extrabold text-white mt-6 mb-3 border-b border-slate-800/80 pb-2 bg-gradient-to-r from-white to-slate-400 bg-clip-text text-transparent">
            {renderInlineFormatting(line.substring(2))}
          </h1>
        );
      } else if (line.startsWith('## ')) {
        elements.push(
          <h2 key={i} className="text-lg md:text-xl font-bold text-white mt-5 mb-2.5 border-b border-slate-800/50 pb-1">
            {renderInlineFormatting(line.substring(3))}
          </h2>
        );
      } else if (line.startsWith('### ')) {
        elements.push(
          <h3 key={i} className="text-md md:text-lg font-semibold text-slate-100 mt-4 mb-2">
            {renderInlineFormatting(line.substring(4))}
          </h3>
        );
      } else if (line.trim() === '') {
        elements.push(<div key={i} className="h-2"></div>);
      } else {
        if (line.startsWith('|') && i < lines.length - 1 && lines[i+1].includes('|')) {
          elements.push(
            <p key={i} className="font-mono text-[11px] bg-slate-900/40 p-2 border-x border-slate-800 text-purple-300">
              {line}
            </p>
          );
        } else {
          elements.push(
            <p key={i} className="mb-3 text-slate-300 text-sm leading-relaxed font-light">
              {renderInlineFormatting(line)}
            </p>
          );
        }
      }
    }

    flushList(lines.length);
    flushCodeBlock(lines.length);

    return <div className="space-y-1">{elements}</div>;
  };

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    addToast("Rapport copié dans le presse-papiers !", "success");
  };

  const downloadReport = (report: Report) => {
    const blob = new Blob([report.report_markdown], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `deepsearch_report_${report.id}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    addToast("Téléchargement lancé !", "success");
  };

  return (
    <div className="min-h-screen bg-[#07090e] text-slate-100 pb-16 font-sans relative overflow-x-hidden">
      
      {/* Background soft lighting glows */}
      <div className="absolute top-0 left-1/4 w-[600px] h-[600px] bg-purple-900/5 rounded-full blur-[120px] pointer-events-none"></div>
      <div className="absolute bottom-10 right-1/4 w-[700px] h-[700px] bg-indigo-900/5 rounded-full blur-[150px] pointer-events-none"></div>

      {/* Header */}
      <header className="border-b border-slate-800/80 bg-slate-950/40 backdrop-blur-xl sticky top-0 z-40 w-full">
        <div className="w-full px-4 md:px-8 h-16 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-gradient-to-tr from-purple-600 to-indigo-600 rounded-xl shadow-lg shadow-purple-500/20">
              <Search className="h-5 w-5 text-white" />
            </div>
            <div>
              <h1 className="text-md sm:text-lg font-bold bg-gradient-to-r from-white via-slate-200 to-slate-400 bg-clip-text text-transparent">
                Planification Web Deepsearch
              </h1>
            </div>
          </div>
          <div className="flex items-center gap-4">
            <button 
              onClick={() => { fetchTasks(); fetchReports(); addToast("Données synchronisées !", "info"); }}
              className="p-2 px-3 hover:bg-slate-900 border border-slate-800 rounded-xl transition-all cursor-pointer text-slate-400 hover:text-white flex items-center gap-2 text-xs"
              title="Synchroniser"
            >
              <RefreshCw size={14} className={(loadingTasks || loadingReports) ? "animate-spin" : ""} />
              <span>Synchroniser</span>
            </button>
            <div className="flex items-center gap-2">
              <div className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse"></div>
              <span className="text-[10px] text-slate-400 font-mono hidden sm:inline">Actif</span>
            </div>
          </div>
        </div>
      </header>

      {/* Toasts */}
      <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm w-full">
        {toasts.map((toast) => (
          <div 
            key={toast.id}
            className={`p-3.5 rounded-xl shadow-2xl border backdrop-blur-md flex items-center gap-3 transition-all ${
              toast.type === 'success' 
                ? 'bg-emerald-950/80 border-emerald-855 text-emerald-300' 
                : toast.type === 'error' 
                ? 'bg-red-950/80 border-red-855 text-red-300' 
                : 'bg-slate-900/90 border-slate-800 text-purple-300'
            }`}
          >
            {toast.type === 'success' && <CheckCircle2 size={16} />}
            {toast.type === 'error' && <AlertTriangle size={16} />}
            {toast.type === 'info' && <Sparkles size={16} />}
            <span className="text-xs font-medium">{toast.message}</span>
          </div>
        ))}
      </div>

      {/* Full-width content wrapper */}
      <div className="w-full px-4 md:px-8 mt-8 space-y-8">
        
        {/* TOP SECTION: 2 Column Workspace Grid (Full width) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
          
          {/* COLUMN 1: Unified Conception & Schedule Form */}
          <div className="lg:col-span-5 flex flex-col">
            <div className="bg-slate-900/20 backdrop-blur-xl border border-slate-800/60 rounded-2xl p-6 shadow-xl relative flex-1 flex flex-col justify-between">
              
              <form onSubmit={(e) => e.preventDefault()} className="space-y-5 flex-1 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2.5 mb-5 border-b border-slate-800/60 pb-3">
                    <Sparkles className="text-purple-400 h-4.5 w-4.5" />
                    <h2 className="text-sm font-bold text-white uppercase tracking-wider">
                      Conception & Planification de la Fiche
                    </h2>
                  </div>

                  <div className="space-y-4">
                    {/* Query */}
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
                        Sujet de recherche profonde
                      </label>
                      <input 
                        type="text"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder="Ex: Avancées technologiques de la fusion froide en 2026..."
                        className="w-full bg-slate-950 border border-slate-800/80 focus:border-purple-500 focus:ring-1 focus:ring-purple-500/30 rounded-xl py-3 px-4 text-xs text-slate-200 outline-none transition-all placeholder:text-slate-700"
                      />
                    </div>

                    {/* Model & Email */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
                          Moteur LLM IA
                        </label>
                        <select
                          value={llmChoice}
                          onChange={(e) => setLlmChoice(e.target.value)}
                          className="w-full bg-slate-950 border border-slate-800/80 focus:border-purple-500 focus:ring-1 focus:ring-purple-500/30 rounded-xl py-3 px-3 text-xs text-slate-300 outline-none transition-all cursor-pointer"
                        >
                          <option value="gemini-medium">Gemini 3.5 Flash (Medium)</option>
                          <option value="gemini-high">Gemini 3.5 Flash (High)</option>
                          <option value="gemini-low">Gemini 3.5 Flash (Low)</option>
                          <option value="gemini-3.1-pro">Gemini 3.1 Pro</option>
                          <option value="minimax-m3">MiniMax M3</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-2">
                          Email de réception
                        </label>
                        <div className="relative">
                          <input 
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="exemple@email.com"
                            className="w-full bg-slate-950 border border-slate-800/80 focus:border-purple-500 focus:ring-1 focus:ring-purple-500/30 rounded-xl py-3 pl-9 pr-4 text-xs text-slate-200 outline-none transition-all placeholder:text-slate-700"
                          />
                          <Mail className="absolute left-3 top-3.5 h-3.5 w-3.5 text-slate-600" />
                        </div>
                      </div>
                    </div>

                    {/* Scheduling trigger presets */}
                    <div className="border-t border-slate-800/80 pt-4 mt-2">
                      <label className="block text-[11px] font-semibold text-slate-400 uppercase tracking-wider mb-3 flex items-center gap-1">
                        <Calendar size={13} className="text-purple-400" />
                        Périodicité Scheduler
                      </label>
                      <div className="grid grid-cols-4 gap-2">
                        {[
                          { label: 'Minutes', val: 'minutes' },
                          { label: '1 Heure', val: '3600' },
                          { label: 'Heures', val: 'hours' },
                          { label: 'Semaines', val: 'weeks' },
                        ].map((item) => (
                          <button
                            key={item.val}
                            type="button"
                            onClick={() => setPeriodicityPreset(item.val)}
                            className={`py-2 px-1 text-center text-[10px] font-semibold rounded-lg border transition-all cursor-pointer ${
                              periodicityPreset === item.val
                                ? 'bg-purple-900/30 border-purple-500 text-purple-300'
                                : 'bg-slate-950 border-slate-800/80 text-slate-400 hover:bg-slate-900'
                            }`}
                          >
                            {item.label}
                          </button>
                        ))}
                      </div>
                      
                      {/* Minutes selection */}
                      {periodicityPreset === 'minutes' && (
                        <div className="mt-3 p-3 bg-slate-950/40 border border-slate-850 rounded-xl animate-fadeIn">
                          <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
                            Exécuter toutes les (N) minutes
                          </label>
                          <input 
                            type="number"
                            min="1"
                            value={minutesCount}
                            onChange={(e) => setMinutesCount(Math.max(1, parseInt(e.target.value) || 1))}
                            className="w-24 bg-slate-950 border border-slate-800 focus:border-purple-500 rounded-lg py-1.5 px-2.5 text-xs text-slate-300 outline-none"
                          />
                        </div>
                      )}

                      {/* Hours selection */}
                      {periodicityPreset === 'hours' && (
                        <div className="mt-3 p-3 bg-slate-950/40 border border-slate-850 rounded-xl animate-fadeIn">
                          <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
                            Exécuter toutes les (N) heures
                          </label>
                          <input 
                            type="number"
                            min="1"
                            value={hoursCount}
                            onChange={(e) => setHoursCount(Math.max(1, parseInt(e.target.value) || 1))}
                            className="w-24 bg-slate-950 border border-slate-800 focus:border-purple-500 rounded-lg py-1.5 px-2.5 text-xs text-slate-300 outline-none"
                          />
                        </div>
                      )}

                      {/* Weeks selection */}
                      {periodicityPreset === 'weeks' && (
                        <div className="mt-3 space-y-3 p-4 bg-slate-950/40 border border-slate-850 rounded-xl animate-fadeIn">
                          <div className="grid grid-cols-2 gap-3">
                            <div>
                              <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
                                Périodicité (Semaines)
                              </label>
                              <input 
                                type="number"
                                min="1"
                                value={weeksCount}
                                onChange={(e) => setWeeksCount(Math.max(1, parseInt(e.target.value) || 1))}
                                className="w-full bg-slate-950 border border-slate-800 focus:border-purple-500 rounded-lg py-1.5 px-2.5 text-xs text-slate-300 outline-none"
                              />
                            </div>

                            <div>
                              <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
                                Jour de la semaine
                              </label>
                              <select
                                value={weeksDay}
                                onChange={(e) => setWeeksDay(e.target.value)}
                                className="w-full bg-slate-950 border border-slate-800 focus:border-purple-500 rounded-lg py-1.5 px-2 text-xs text-slate-300 outline-none cursor-pointer"
                              >
                                <option value="mon">Lundi</option>
                                <option value="tue">Mardi</option>
                                <option value="wed">Mercredi</option>
                                <option value="thu">Jeudi</option>
                                <option value="fri">Vendredi</option>
                                <option value="sat">Samedi</option>
                                <option value="sun">Dimanche</option>
                              </select>
                            </div>
                          </div>

                          <div>
                            <label className="block text-[10px] font-semibold text-slate-500 uppercase tracking-wider mb-1">
                              Heure de livraison du mail
                            </label>
                            <input 
                              type="time"
                              value={weeksTime}
                              onChange={(e) => setWeeksTime(e.target.value)}
                              className="w-full bg-slate-950 border border-slate-800 focus:border-purple-500 rounded-lg py-1.5 px-2.5 text-xs text-slate-300 outline-none"
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Form Action buttons */}
                <div className="flex gap-3 pt-6 border-t border-slate-800/40 mt-6">
                  <button
                    onClick={handleImmediateSearch}
                    disabled={submittingSearch || submittingTask}
                    className="flex-1 bg-slate-950 hover:bg-slate-900 border border-slate-800 hover:border-slate-700 text-slate-300 py-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    {submittingSearch ? (
                      <Loader2 size={13} className="animate-spin text-purple-400" />
                    ) : (
                      <Search size={13} className="text-purple-400" />
                    )}
                    Lancer Recherche Immédiate
                  </button>

                  <button
                    onClick={handleSaveAndSchedule}
                    disabled={submittingSearch || submittingTask}
                    className="flex-1 bg-gradient-to-r from-purple-700 to-indigo-700 hover:from-purple-600 hover:to-indigo-600 text-white py-3 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer disabled:opacity-50"
                  >
                    {submittingTask ? (
                      <Loader2 size={13} className="animate-spin" />
                    ) : (
                      <PlusCircle size={13} />
                    )}
                    Planifier dans le Pipe
                  </button>
                </div>
              </form>

            </div>
          </div>

          {/* COLUMN 2: Reports History List & Live Viewer */}
          <div className="lg:col-span-7 grid grid-cols-1 md:grid-cols-12 gap-8 items-stretch">
            
            {/* Reports index sidebar */}
            <div className="md:col-span-5 bg-slate-900/20 backdrop-blur-xl border border-slate-800/60 rounded-2xl p-5 shadow-xl flex flex-col max-h-[500px] lg:max-h-[550px] overflow-hidden">
              <div className="flex items-center justify-between mb-4 pb-2 border-b border-slate-850">
                <div className="flex items-center gap-2">
                  <FileText className="text-purple-400 h-4 w-4" />
                  <h2 className="text-xs font-bold text-white uppercase tracking-wider">Rapports ({reports.length})</h2>
                </div>
                {loadingReports && <Loader2 size={12} className="animate-spin text-purple-400" />}
              </div>

              {/* Bulk Selection control bar */}
              {reports.length > 0 && (
                <div className="flex items-center justify-between p-2.5 mb-3 bg-slate-950/40 rounded-xl border border-slate-800/80 text-xs">
                  <div className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={selectedReportIds.length === reports.length && reports.length > 0}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setSelectedReportIds(reports.map((r) => r.id));
                        } else {
                          setSelectedReportIds([]);
                        }
                      }}
                      className="h-3.5 w-3.5 rounded border-slate-800 bg-slate-950 accent-purple-500 cursor-pointer"
                    />
                    <span className="text-[10px] text-slate-400 font-mono">
                      {selectedReportIds.length} sélectionné(s)
                    </span>
                  </div>
                  {selectedReportIds.length > 0 && (
                    <button
                      onClick={handleBatchDeleteReports}
                      className="text-[10px] font-bold text-red-400 hover:text-red-300 flex items-center gap-1 cursor-pointer transition-colors"
                    >
                      <Trash2 size={11} /> Supprimer
                    </button>
                  )}
                </div>
              )}

              {reports.length === 0 ? (
                <div className="flex-1 flex flex-col items-center justify-center text-center py-20">
                  <FileText size={28} className="text-slate-800 mb-2" />
                  <p className="text-[11px] text-slate-500">Aucun rapport disponible.</p>
                </div>
              ) : (
                <div className="flex-1 overflow-y-auto space-y-2 pr-1">
                  {reports.map((report) => {
                    const isSelected = selectedReport?.id === report.id;
                    const isChecked = selectedReportIds.includes(report.id);
                    return (
                      <div
                        key={report.id}
                        onClick={() => setSelectedReport(report)}
                        className={`w-full p-3 rounded-xl border transition-all flex items-center gap-2 cursor-pointer ${
                          isSelected 
                            ? 'bg-purple-950/20 border-purple-500/80 shadow-md' 
                            : 'bg-slate-950/30 border-slate-900/60 hover:border-slate-800 hover:bg-slate-900/25'
                        }`}
                      >
                        {/* Checkbox selector */}
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={(e) => {
                            e.stopPropagation();
                            if (e.target.checked) {
                              setSelectedReportIds((prev) => [...prev, report.id]);
                            } else {
                              setSelectedReportIds((prev) => prev.filter((id) => id !== report.id));
                            }
                          }}
                          className="h-3.5 w-3.5 rounded border-slate-800 bg-slate-950 accent-purple-500 cursor-pointer shrink-0"
                        />
                        
                        <div className="min-w-0 flex-1">
                          <p className={`font-medium text-xs truncate ${isSelected ? 'text-white' : 'text-slate-300'}`}>
                            {report.query}
                          </p>
                          <div className="flex items-center gap-1.5 mt-1 text-[9px] text-slate-500 font-mono">
                            <span>
                              {formatTime(report.created_at).split(' ')[0]}
                            </span>
                            <span>•</span>
                            <span className={`uppercase font-bold ${
                              report.status === 'success' 
                                ? 'text-emerald-500' 
                                : report.status === 'warning' 
                                ? 'text-amber-500' 
                                : 'text-red-500'
                            }`}>
                              {report.status}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {/* Trash Report */}
                          <button
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteReport(report.id);
                            }}
                            className="p-1 hover:bg-red-950/40 text-slate-650 hover:text-red-400 rounded transition-colors"
                            title="Supprimer le rapport"
                          >
                            <Trash2 size={11} />
                          </button>
                          <ChevronRight 
                            size={12} 
                            className={`text-slate-700 transition-transform ${
                              isSelected ? 'translate-x-0.5 text-purple-400' : 'group-hover:translate-x-0.5'
                            }`} 
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Reports content view */}
            <div className="md:col-span-7 bg-slate-900/20 backdrop-blur-xl border border-slate-800/60 rounded-2xl shadow-xl flex flex-col max-h-[500px] lg:max-h-[550px] overflow-hidden">
              {selectedReport ? (
                <>
                  {/* Viewer Toolbar */}
                  <div className="p-4 border-b border-slate-800/80 bg-slate-950/40 flex justify-between items-center gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-[9px] font-bold text-purple-400 uppercase font-mono">
                          Rapport #{selectedReport.id}
                        </span>
                        {selectedReport.thinking_markdown && (
                          <span className="px-1.5 py-0.2 rounded bg-purple-950/40 border border-purple-800/40 text-purple-300 text-[8px] font-semibold flex items-center gap-0.5">
                            <Brain size={8} /> Raisonnement dispo
                          </span>
                        )}
                      </div>
                      <h3 className="text-xs font-semibold text-white truncate mt-0.5" title={selectedReport.query}>
                        {selectedReport.query}
                      </h3>
                    </div>
                    <div className="flex items-center gap-1">
                      <button
                        onClick={() => copyToClipboard(selectedReport.report_markdown)}
                        className="p-2 hover:bg-slate-900 rounded-lg text-slate-400 hover:text-white transition-colors cursor-pointer"
                        title="Copier"
                      >
                        <Copy size={13} />
                      </button>
                      <button
                        onClick={() => downloadReport(selectedReport)}
                        className="p-2 hover:bg-slate-900 rounded-lg text-slate-400 hover:text-white transition-colors cursor-pointer"
                        title="Télécharger"
                      >
                        <Download size={13} />
                      </button>
                      <button
                        onClick={() => handleDeleteReport(selectedReport.id)}
                        className="p-2 hover:bg-red-950 rounded-lg text-slate-400 hover:text-red-400 transition-colors cursor-pointer"
                        title="Supprimer le rapport"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>

                  {/* Warning detail */}
                  {selectedReport.status !== 'success' && (
                    <div className={`px-4 py-2 border-b text-[10px] flex items-center gap-2 ${
                      selectedReport.status === 'warning' 
                        ? 'bg-amber-950/15 border-amber-900/30 text-amber-300' 
                        : 'bg-red-950/15 border-red-900/30 text-red-300'
                    }`}>
                      <AlertTriangle size={12} className="shrink-0" />
                      <span>{selectedReport.error_message || 'Statut warning.'}</span>
                    </div>
                  )}

                  {/* Metadata bar */}
                  <div className="px-4 py-2 bg-slate-950/10 border-b border-slate-800/40 flex items-center justify-between text-[10px] text-slate-400 font-mono">
                    <span>Modèle : {getModelName(selectedReport.llm_choice)}</span>
                    <span>Date : {formatTime(selectedReport.created_at)}</span>
                  </div>

                  {/* Content scroll area */}
                  <div className="flex-1 overflow-y-auto p-5 space-y-5 bg-slate-950/15">
                    
                    {/* Collapsible Chain of Thought Section */}
                    {selectedReport.thinking_markdown && (
                      <div className="border border-purple-900/50 bg-purple-950/10 rounded-xl overflow-hidden shadow-inner shadow-purple-900/10">
                        <button
                          onClick={() => setShowThinking(!showThinking)}
                          className="w-full px-4 py-3 bg-purple-950/20 hover:bg-purple-950/30 flex items-center justify-between transition-all cursor-pointer text-left"
                        >
                          <div className="flex items-center gap-2 text-purple-300 text-xs font-semibold">
                            <Brain size={14} className="text-purple-400 animate-pulse" />
                            <span>🧠 Chaîne de Pensée / Raisonnement de l'IA</span>
                          </div>
                          <span className="text-[10px] text-purple-400 font-semibold uppercase">
                            {showThinking ? 'Masquer' : 'Afficher'}
                          </span>
                        </button>
                        
                        {showThinking && (
                          <div className="p-4 border-t border-purple-900/30 text-xs text-purple-200/90 font-light leading-relaxed whitespace-pre-wrap bg-slate-950/20 font-mono border-dashed">
                            {selectedReport.thinking_markdown}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Final Markdown report */}
                    <div className="prose prose-invert max-w-none">
                      {renderMarkdown(selectedReport.report_markdown)}
                    </div>

                    {/* Sources */}
                    {selectedReport.sources && selectedReport.sources.length > 0 && (
                      <div className="pt-4 border-t border-slate-800/60">
                        <h4 className="text-[10px] font-bold text-slate-500 uppercase tracking-widest mb-3">
                          Sources Indexées ({selectedReport.sources.length})
                        </h4>
                        <ul className="space-y-2">
                          {selectedReport.sources.map((src, idx) => (
                            <li key={idx} className="text-xs flex items-start gap-2 text-slate-400">
                              <span className="text-[9px] bg-slate-900 px-1 py-0.5 rounded font-mono border border-slate-800 text-purple-400">
                                {idx + 1}
                              </span>
                              <div className="min-w-0">
                                <a 
                                  href={src.url} 
                                  target="_blank" 
                                  rel="noopener noreferrer" 
                                  className="hover:underline text-slate-300 flex items-center gap-1 font-medium"
                                >
                                  {src.title || src.url} <ExternalLink size={9} className="shrink-0 text-slate-500" />
                                </a>
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="flex-1 flex flex-col items-center justify-center text-center p-8 py-20">
                  <Search size={36} className="text-slate-800 mb-3" />
                  <h3 className="text-xs font-semibold text-slate-300">Aucun rapport sélectionné</h3>
                  <p className="text-[11px] text-slate-500 mt-1 max-w-xs">
                    Choisissez une recherche terminée dans l'historique pour explorer la synthèse et la chaîne de pensées.
                  </p>
                </div>
              )}
            </div>

          </div>

        </div>

        {/* BOTTOM SECTION: Administration du Pipe (Admin Panel - Wide) */}
        <div className="bg-slate-900/20 backdrop-blur-xl border border-slate-800/60 rounded-2xl p-6 shadow-xl w-full">
          <div className="flex items-center justify-between mb-6 border-b border-slate-850 pb-3">
            <div className="flex items-center gap-2.5">
              <Calendar className="text-purple-400 h-4.5 w-4.5" />
              <h2 className="text-sm font-bold text-white uppercase tracking-wider">
                Administration du Pipe de Recherche ({tasks.length})
              </h2>
            </div>
            <div className="text-xs text-slate-400 font-mono">
              Fiches Actives : {tasks.filter(t => t.is_active).length}
            </div>
          </div>

          {tasks.length === 0 ? (
            <div className="text-center py-12 border border-dashed border-slate-800/60 rounded-xl bg-slate-950/20">
              <Calendar size={32} className="mx-auto text-slate-700 mb-2" />
              <p className="text-xs text-slate-400">Le pipeline de recherche planifiée est vide.</p>
            </div>
          ) : (
            <div className="overflow-x-auto w-full">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-800/80 text-[10px] text-slate-400 uppercase font-semibold font-mono bg-slate-950/30">
                    <th className="py-3.5 px-4">Fiche / Requête</th>
                    <th className="py-3.5 px-4">Configuration (LLM / Mail)</th>
                    <th className="py-3.5 px-4">Périodicité Planifiée</th>
                    <th className="py-3.5 px-4">Dernière Exécution</th>
                    <th className="py-3.5 px-4">Prochaine Exécution</th>
                    <th className="py-3.5 px-4 text-center">Statut</th>
                    <th className="py-3.5 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-850/60 text-xs">
                  {tasks.map((task) => (
                    <tr 
                      key={task.id} 
                      className={`hover:bg-slate-900/10 transition-colors ${
                        task.is_active ? '' : 'opacity-55'
                      }`}
                    >
                      {/* Query */}
                      <td className="py-4 px-4 font-semibold text-slate-200 min-w-[200px]">
                        {task.query}
                      </td>

                      {/* Config parameters */}
                      <td className="py-4 px-4">
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5">
                            <span className="px-1.5 py-0.2 rounded bg-slate-800 border border-slate-700 text-purple-300 font-mono text-[9px] uppercase">
                              {task.llm_choice.replace('gemini-', 'gemini ')}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-400 flex items-center gap-1">
                            <Mail size={10} className="text-slate-500" />
                            {task.email}
                          </div>
                        </div>
                      </td>

                      {/* Periodicity */}
                      <td className="py-4 px-4 font-medium text-purple-300">
                        {getReadableSchedule(task.cron_expression)}
                      </td>

                      {/* Run times */}
                      <td className="py-4 px-4 text-[10px] text-slate-400 font-mono">
                        {formatTime(task.last_run_at)}
                      </td>

                      <td className="py-4 px-4 text-[10px] text-slate-400 font-mono">
                        {task.is_active ? (
                          <span className="text-indigo-300">{formatTime(task.next_run_at)}</span>
                        ) : (
                          <span className="text-slate-600">Suspendu</span>
                        )}
                      </td>

                      {/* Status */}
                      <td className="py-4 px-4 text-center">
                        <span className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                          task.is_active 
                            ? 'bg-emerald-950/60 border border-emerald-805 text-emerald-300' 
                            : 'bg-slate-900 border border-slate-800 text-slate-500'
                        }`}>
                          {task.is_active ? 'Actif' : 'Suspendu'}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="py-4 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {/* Toggle Power */}
                          <button
                            onClick={() => handleToggleTask(task.id)}
                            disabled={actionTaskId === task.id}
                            className={`p-1.5 rounded-lg border transition-all cursor-pointer ${
                              task.is_active 
                                ? 'bg-purple-950/30 border-purple-800 text-purple-400 hover:bg-purple-900/30' 
                                : 'bg-slate-900 border-slate-850 text-slate-500 hover:bg-slate-800'
                            }`}
                            title={task.is_active ? "Désactiver" : "Activer"}
                          >
                            <Power size={12} />
                          </button>

                          {/* Run immediately */}
                          <button
                            onClick={() => handleRunTaskImmediately(task.id)}
                            disabled={actionTaskId === task.id || !task.is_active}
                            className="p-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-850 rounded-lg text-slate-300 hover:text-white transition-all cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                            title="Lancer maintenant (tâche de fond)"
                          >
                            <Play size={12} />
                          </button>

                          {/* Edit scheduling */}
                          <button
                            onClick={() => openEditModal(task)}
                            disabled={actionTaskId === task.id}
                            className="p-1.5 bg-slate-900 hover:bg-slate-800 border border-slate-850 text-slate-300 hover:text-purple-300 rounded-lg transition-all cursor-pointer"
                            title="Modifier la fiche"
                          >
                            <Edit size={12} />
                          </button>

                          {/* Delete task */}
                          <button
                            onClick={() => handleDeleteTask(task.id)}
                            disabled={actionTaskId === task.id}
                            className="p-1.5 bg-slate-900 hover:bg-red-950 border border-slate-850 hover:border-red-900 text-slate-500 hover:text-red-400 rounded-lg transition-all cursor-pointer"
                            title="Supprimer"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

      </div>

      {/* EDIT SCHEDULING DIALOG MODAL */}
      {editingTask && (
        <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-slate-900 border border-slate-800 rounded-2xl w-full max-w-lg shadow-2xl p-6 relative">
            
            <button 
              onClick={() => setEditingTask(null)}
              className="absolute top-4 right-4 p-1 hover:bg-slate-800 rounded-lg text-slate-500 hover:text-white transition-colors cursor-pointer"
            >
              <X size={16} />
            </button>

            <h3 className="text-sm font-bold text-white uppercase tracking-wider mb-5 flex items-center gap-2">
              <Edit size={16} className="text-purple-400" />
              Modifier la Fiche de Recherche
            </h3>

            <form onSubmit={handleSaveEdit} className="space-y-4">
              
              {/* Query input */}
              <div>
                <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
                  Sujet de recherche
                </label>
                <input 
                  type="text"
                  value={editQuery}
                  onChange={(e) => setEditQuery(e.target.value)}
                  className="w-full bg-slate-950 border border-slate-800 focus:border-purple-500 rounded-xl py-2 px-3 text-xs text-slate-200 outline-none"
                />
              </div>

              {/* Model & Email */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
                    Moteur LLM
                  </label>
                  <select
                    value={editLlmChoice}
                    onChange={(e) => setEditLlmChoice(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 focus:border-purple-500 rounded-xl py-2 px-2.5 text-xs text-slate-300 outline-none cursor-pointer"
                  >
                    <option value="gemini-medium">Gemini 3.5 Flash (Medium)</option>
                    <option value="gemini-high">Gemini 3.5 Flash (High)</option>
                    <option value="gemini-low">Gemini 3.5 Flash (Low)</option>
                    <option value="gemini-3.1-pro">Gemini 3.1 Pro</option>
                    <option value="minimax-m3">MiniMax M3</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-1">
                    Email de notification
                  </label>
                  <input 
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="w-full bg-slate-950 border border-slate-800 focus:border-purple-500 rounded-xl py-2 px-3 text-xs text-slate-200 outline-none"
                  />
                </div>
              </div>

              {/* Periodicity */}
              <div className="border-t border-slate-800/80 pt-4 mt-2">
                <label className="block text-[10px] font-semibold text-slate-400 uppercase mb-2">
                  Planification
                </label>
                
                <div className="grid grid-cols-4 gap-2 mb-3">
                  {[
                    { label: 'Minutes', val: 'minutes' },
                    { label: '1 Heure', val: '3600' },
                    { label: 'Heures', val: 'hours' },
                    { label: 'Semaines', val: 'weeks' },
                  ].map((item) => (
                    <button
                      key={item.val}
                      type="button"
                      onClick={() => setEditPeriodPreset(item.val)}
                      className={`py-2 px-1 text-center text-[9px] font-semibold rounded-lg border transition-all cursor-pointer ${
                        editPeriodPreset === item.val
                          ? 'bg-purple-900/30 border-purple-500 text-purple-300'
                          : 'bg-slate-950 border-slate-800 text-slate-400 hover:bg-slate-900'
                      }`}
                    >
                      {item.label}
                    </button>
                  ))}
                </div>

                {/* Edit custom minutes trigger */}
                {editPeriodPreset === 'minutes' && (
                  <div className="mt-3 p-3 bg-slate-950/40 border border-slate-850 rounded-xl">
                    <label className="block text-[9px] font-bold text-slate-500 uppercase mb-1">
                      Exécuter toutes les (N) minutes
                    </label>
                    <input 
                      type="number"
                      min="1"
                      value={editMinutesCount}
                      onChange={(e) => setEditMinutesCount(Math.max(1, parseInt(e.target.value) || 1))}
                      className="w-24 bg-slate-950 border border-slate-800 focus:border-purple-500 rounded-lg py-1 px-2.5 text-xs text-slate-300 outline-none"
                    />
                  </div>
                )}

                {/* Edit custom hours trigger */}
                {editPeriodPreset === 'hours' && (
                  <div className="mt-3 p-3 bg-slate-950/40 border border-slate-850 rounded-xl">
                    <label className="block text-[9px] font-bold text-slate-500 uppercase mb-1">
                      Exécuter toutes les (N) heures
                    </label>
                    <input 
                      type="number"
                      min="1"
                      value={editHoursCount}
                      onChange={(e) => setEditHoursCount(Math.max(1, parseInt(e.target.value) || 1))}
                      className="w-24 bg-slate-950 border border-slate-800 focus:border-purple-500 rounded-lg py-1 px-2.5 text-xs text-slate-300 outline-none"
                    />
                  </div>
                )}

                {/* Edit custom weeks trigger */}
                {editPeriodPreset === 'weeks' && (
                  <div className="mt-3 space-y-3 p-3 bg-slate-950/40 border border-slate-850 rounded-xl">
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[9px] font-bold text-slate-500 uppercase mb-1">Semaines</label>
                        <input 
                          type="number"
                          min="1"
                          value={editWeeksCount}
                          onChange={(e) => setEditWeeksCount(Math.max(1, parseInt(e.target.value) || 1))}
                          className="w-full bg-slate-950 border border-slate-800 focus:border-purple-500 rounded-lg py-1 px-2 text-xs text-slate-300 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[9px] font-bold text-slate-500 uppercase mb-1">Jour</label>
                        <select
                          value={editWeeksDay}
                          onChange={(e) => setEditWeeksDay(e.target.value)}
                          className="w-full bg-slate-950 border border-slate-800 focus:border-purple-500 rounded-lg py-1 px-1.5 text-xs text-slate-300 outline-none cursor-pointer"
                        >
                          <option value="mon">Lundi</option>
                          <option value="tue">Mardi</option>
                          <option value="wed">Mercredi</option>
                          <option value="thu">Jeudi</option>
                          <option value="fri">Vendredi</option>
                          <option value="sat">Samedi</option>
                          <option value="sun">Dimanche</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="block text-[9px] font-bold text-slate-500 uppercase mb-1">Heure</label>
                      <input 
                        type="time"
                        value={editWeeksTime}
                        onChange={(e) => setEditWeeksTime(e.target.value)}
                        className="w-full bg-slate-950 border border-slate-800 focus:border-purple-500 rounded-lg py-1 px-2 text-xs text-slate-300 outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Modal Actions */}
              <div className="flex gap-3 pt-4 border-t border-slate-800/60 mt-4">
                <button
                  type="button"
                  onClick={() => setEditingTask(null)}
                  className="px-4 bg-slate-950 hover:bg-slate-900 border border-slate-800 hover:border-slate-700 text-slate-400 py-2.5 rounded-xl text-xs font-semibold cursor-pointer"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="flex-1 bg-gradient-to-r from-purple-700 to-indigo-700 hover:from-purple-600 hover:to-indigo-600 text-white py-2.5 rounded-xl text-xs font-bold cursor-pointer"
                >
                  Sauvegarder les modifications
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

    </div>
  );
}
