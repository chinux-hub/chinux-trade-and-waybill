'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  Bot,
  X,
  Send,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  ArrowUpRight,
  Copy,
  Check,
  Sparkles,
} from 'lucide-react';
import { AgentActionChip, runChinuxAgentCommand } from '@/lib/chinuxAgent';
import { storage } from '@/lib/storage';

interface Message {
  id: string;
  sender: 'user' | 'bot';
  text: string;
  time: string;
  badge?: string;
  actions?: AgentActionChip[];
}

export const ChatbotWidget: React.FC = () => {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [input, setInput] = useState('');
  const [isListening, setIsListening] = useState(false);
  const [voiceFeedbackOn, setVoiceFeedbackOn] = useState(true);
  const [voiceNotice, setVoiceNotice] = useState<string | null>(null);
  const [copiedActionKey, setCopiedActionKey] = useState<string | null>(null);
  const [shopSubtitle, setShopSubtitle] = useState('Shop-Aware Agent • Voice Ready');

  const [messages, setMessages] = useState<Message[]>([
    {
      id: '1',
      sender: 'bot',
      text: 'Nnoo! I am Chinux AI, your shop-aware voice & action assistant. Tap the Mic or type a task like: "Brief me on the shop", "Log sale of 4 brake pads at 45000", "Settle ugwo for WB-8924", or "Open upload stock".',
      time: 'Just now',
    },
  ]);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const recognitionRef = useRef<any>(null);

  useEffect(() => {
    const syncShopLabel = () => {
      const p = storage.getProfile();
      const label = p.businessName
        ? `${p.businessName} • Voice Agent`
        : 'Shop-Aware Agent • Voice Ready';
      setShopSubtitle(label);
    };
    syncShopLabel();
    window.addEventListener('chinux_data_updated', syncShopLabel);
    return () => window.removeEventListener('chinux_data_updated', syncShopLabel);
  }, [isOpen]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    return () => {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {}
      }
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
        try {
          window.speechSynthesis.cancel();
        } catch {}
      }
    };
  }, []);

  const speakText = (summary: string) => {
    if (!voiceFeedbackOn || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    try {
      window.speechSynthesis.cancel();
      const clean = summary.replace(/[*_`#•→]/g, '').trim();
      if (!clean) return;
      const utter = new SpeechSynthesisUtterance(clean);
      utter.lang = 'en-NG';
      utter.rate = 1.02;
      window.speechSynthesis.speak(utter);
    } catch {}
  };

  const handleSend = (textToSend?: string, triggeredByVoice = false) => {
    const query = (textToSend ?? input).trim();
    if (!query) return;

    const userMsg: Message = {
      id: Date.now().toString(),
      sender: 'user',
      text: query,
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      badge: triggeredByVoice ? 'Voice Command' : undefined,
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setInput('');
    setVoiceNotice(null);

    setTimeout(() => {
      const result = runChinuxAgentCommand(query);

      const botMsg: Message = {
        id: (Date.now() + 1).toString(),
        sender: 'bot',
        text: result.reply,
        time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        badge: result.actionPerformed,
        actions: result.actions,
      };

      setMessages((prev) => [...prev, botMsg]);

      if (triggeredByVoice || voiceFeedbackOn) {
        speakText(result.speechSummary);
      }

      if (result.navigateTo) {
        const dest = result.navigateTo;
        setTimeout(() => {
          router.push(dest);
        }, 450);
      }
    }, 180);
  };

  const toggleVoiceCommand = () => {
    if (typeof window === 'undefined') return;
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRec) {
      setVoiceNotice('Voice input is not supported in this browser. Try Chrome or Edge.');
      return;
    }

    if (isListening && recognitionRef.current) {
      try {
        recognitionRef.current.stop();
      } catch {}
      setIsListening(false);
      return;
    }

    setVoiceNotice(null);
    const recognition = new SpeechRec();
    recognitionRef.current = recognition;
    recognition.lang = 'en-NG';
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    recognition.continuous = false;

    let finalTranscript = '';

    recognition.onstart = () => {
      setIsListening(true);
    };

    recognition.onresult = (event: any) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const chunk = event.results[i][0].transcript;
        if (event.results[i].isFinal) {
          finalTranscript += chunk;
        } else {
          interim += chunk;
        }
      }
      setInput((finalTranscript || interim).trim());
    };

    recognition.onerror = (event: any) => {
      setIsListening(false);
      if (event.error === 'not-allowed') {
        setVoiceNotice('Microphone permission blocked. Allow mic access to use voice commands.');
      } else if (event.error !== 'aborted') {
        setVoiceNotice('Could not hear clearly. Tap Mic and speak again.');
      }
    };

    recognition.onend = () => {
      setIsListening(false);
      const spoken = finalTranscript.trim();
      if (spoken) {
        setInput('');
        handleSend(spoken, true);
      }
    };

    try {
      recognition.start();
    } catch {
      setIsListening(false);
      setVoiceNotice('Could not start microphone right now.');
    }
  };

  return (
    <>
      {/* Floating Trigger Button */}
      <button
        onClick={() => setIsOpen(true)}
        className={`fixed bottom-20 md:bottom-6 right-4 z-40 p-3.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white shadow-xl shadow-emerald-600/40 hover:scale-110 active:scale-95 transition-all flex items-center justify-center ${
          isOpen ? 'hidden' : 'flex'
        }`}
        title="Open Chinux AI Voice & Shop Assistant"
      >
        <Bot className="w-6 h-6" />
        <span className="absolute -top-1 -right-1 w-3.5 h-3.5 bg-amber-400 border-2 border-white dark:border-navy-950 rounded-full animate-pulse" />
      </button>

      {/* Chat Window */}
      {isOpen && (
        <div className="fixed bottom-20 md:bottom-6 right-4 z-50 w-[92vw] sm:w-96 max-h-[560px] h-[520px] bg-white dark:bg-navy-900 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 flex flex-col overflow-hidden animate-slideUp">
          {/* Header */}
          <div className="p-3.5 bg-gradient-to-r from-emerald-600 to-teal-700 text-white flex items-center justify-between">
            <div className="flex items-center gap-2 min-w-0">
              <div className="p-1.5 bg-white/10 rounded-lg shrink-0">
                <Bot className="w-5 h-5 text-white" />
              </div>
              <div className="min-w-0">
                <div className="font-bold text-sm flex items-center gap-1.5">
                  <span>Chinux AI Agent</span>
                  <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                </div>
                <div className="text-[10px] text-emerald-100 flex items-center gap-1 truncate">
                  <span className="w-1.5 h-1.5 bg-emerald-300 rounded-full animate-pulse shrink-0" />
                  <span className="truncate">{shopSubtitle}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => {
                  const next = !voiceFeedbackOn;
                  setVoiceFeedbackOn(next);
                  if (!next && typeof window !== 'undefined' && 'speechSynthesis' in window) {
                    window.speechSynthesis.cancel();
                  }
                }}
                className="p-1.5 rounded-lg hover:bg-white/10 text-white/90 hover:text-white transition-colors"
                title={voiceFeedbackOn ? 'Mute spoken replies' : 'Speak AI replies aloud'}
              >
                {voiceFeedbackOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4 text-emerald-200/70" />}
              </button>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                className="p-1.5 rounded-lg hover:bg-white/10 text-white/80 hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Messages Area */}
          <div className="flex-1 overflow-y-auto p-3.5 space-y-3 bg-slate-50/50 dark:bg-navy-950/40 text-xs">
            {messages.map((m) => (
              <div
                key={m.id}
                className={`flex flex-col ${m.sender === 'user' ? 'items-end' : 'items-start'}`}
              >
                {m.badge && (
                  <span className="text-[9px] font-black uppercase px-2 py-0.5 mb-1 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                    {m.badge}
                  </span>
                )}
                <div
                  className={`p-3 rounded-2xl max-w-[88%] whitespace-pre-wrap leading-relaxed ${
                    m.sender === 'user'
                      ? 'bg-emerald-600 text-white rounded-br-none'
                      : 'bg-white dark:bg-navy-800 text-slate-800 dark:text-slate-100 border border-slate-200/80 dark:border-slate-700/60 rounded-bl-none shadow-sm'
                  }`}
                >
                  {m.text}
                </div>

                {/* Executable Action Chips */}
                {m.actions && m.actions.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-1.5 max-w-[88%]">
                    {m.actions.map((act, idx) => {
                      const key = `${m.id}_${idx}`;
                      if (act.type === 'copy' && act.copyText) {
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => {
                              navigator.clipboard.writeText(act.copyText || '');
                              setCopiedActionKey(key);
                              setTimeout(() => setCopiedActionKey(null), 2000);
                            }}
                            className="px-2.5 py-1 rounded-xl bg-slate-200 dark:bg-navy-800 text-slate-800 dark:text-slate-200 text-[10px] font-bold flex items-center gap-1 hover:bg-slate-300 dark:hover:bg-navy-700"
                          >
                            {copiedActionKey === key ? (
                              <Check className="w-3 h-3 text-emerald-500" />
                            ) : (
                              <Copy className="w-3 h-3" />
                            )}
                            <span>{copiedActionKey === key ? 'Copied' : act.label}</span>
                          </button>
                        );
                      }
                      if (act.externalUrl) {
                        return (
                          <a
                            key={key}
                            href={act.externalUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="px-2.5 py-1 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold flex items-center gap-1 shadow-sm"
                          >
                            <span>{act.label}</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </a>
                        );
                      }
                      if (act.href) {
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => router.push(act.href!)}
                            className="px-2.5 py-1 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-600 dark:text-emerald-300 text-[10px] font-bold flex items-center gap-1"
                          >
                            <span>{act.label}</span>
                            <ArrowUpRight className="w-3 h-3" />
                          </button>
                        );
                      }
                      return null;
                    })}
                  </div>
                )}

                <span className="text-[9px] text-slate-400 mt-1 px-1">{m.time}</span>
              </div>
            ))}
            <div ref={messagesEndRef} />
          </div>

          {voiceNotice && (
            <div className="px-3 py-1.5 bg-amber-500/15 border-t border-amber-500/30 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
              {voiceNotice}
            </div>
          )}

          {/* Preset Quick Agentic Tasks */}
          <div className="p-2 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-navy-900 flex gap-1.5 overflow-x-auto text-[11px] no-scrollbar">
            <button
              type="button"
              onClick={() => handleSend('Brief me on the shop today')}
              className="whitespace-nowrap px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 hover:bg-emerald-100 font-semibold"
            >
              📊 Shop Briefing
            </button>
            <button
              type="button"
              onClick={() => handleSend('How much ugwo is unpaid?')}
              className="whitespace-nowrap px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200"
            >
              💰 Unpaid Ugwo
            </button>
            <button
              type="button"
              onClick={() => handleSend('Check stock catalog')}
              className="whitespace-nowrap px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200"
            >
              📦 Stock Check
            </button>
            <button
              type="button"
              onClick={() => handleSend('Share storefront link')}
              className="whitespace-nowrap px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200"
            >
              🛒 Share Store
            </button>
          </div>

          {/* Input + Voice Command Button */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend();
            }}
            className="p-2.5 border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-navy-900 flex items-center gap-1.5"
          >
            <button
              type="button"
              onClick={toggleVoiceCommand}
              className={`p-2 rounded-xl transition-all shrink-0 ${
                isListening
                  ? 'bg-red-600 text-white animate-pulse shadow-md shadow-red-600/30'
                  : 'bg-slate-100 dark:bg-navy-950 text-slate-600 dark:text-slate-300 hover:text-emerald-500 border border-slate-200 dark:border-slate-800'
              }`}
              title={isListening ? 'Listening... tap to stop' : 'Speak a voice command'}
            >
              {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
            </button>
            <input
              type="text"
              placeholder={isListening ? 'Listening... speak your command' : 'Type or tap Mic to command AI...'}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              className="flex-1 px-3 py-2 text-xs rounded-xl bg-slate-100 dark:bg-navy-950 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-1 focus:ring-emerald-500 border border-transparent dark:border-slate-800"
            />
            <button
              type="submit"
              disabled={!input.trim()}
              className="p-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white rounded-xl transition-colors shrink-0"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}
    </>
  );
};
