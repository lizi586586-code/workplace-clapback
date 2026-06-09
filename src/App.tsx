import React, { useState, useRef, useEffect, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Copy, Check, Shield, Flame, VenetianMask, Zap, Sparkles, X, RotateCcw, ArrowLeft, Settings, Minus } from 'lucide-react';
import idleAvatarRaw from './assets/images/good.png';
import { callLLM, detectProvider } from './api';
import { TRANSLATE_PROMPT, POLITE_PROMPT, SARCASTIC_PROMPT, DIRECT_PROMPT } from '../prompts';

const idleAvatar = chrome.runtime.getURL(idleAvatarRaw);

type Mode = 'polite' | 'sarcastic' | 'direct';
type Role = 'peer' | 'superior' | 'subordinate';

export default function App() {
  const [isOpen, setIsOpen] = useState(false);
  const [isMinimized, setIsMinimized] = useState(false);
  const [showSettingsDialog, setShowSettingsDialog] = useState(false);
  const [customApiKey, setCustomApiKey] = useState(localStorage.getItem('gemini_api_key') || '');
  const [customModelName, setCustomModelName] = useState(localStorage.getItem('gemini_model_name') || '');
  const [tempApiKey, setTempApiKey] = useState('');
  const [tempModelName, setTempModelName] = useState('');
  const [tempApiBase, setTempApiBase] = useState(localStorage.getItem('api_base') || '');
  const [input, setInput] = useState('');
  const [role, setRole] = useState<Role>('peer');
  const [isTranslating, setIsTranslating] = useState(false);
  const [subtext, setSubtext] = useState<string | null>(null);
  const [innerThoughts, setInnerThoughts] = useState<string | null>(null);
  const [flipSubtext, setFlipSubtext] = useState(false);
  const [flipThoughts, setFlipThoughts] = useState(false);
  const [step, setStep] = useState<'input' | 'result'>('input');
  const [isGenerating, setIsGenerating] = useState(false);
  const [reply, setReply] = useState<string | null>(null);
  const [selectedModeLabel, setSelectedModeLabel] = useState('');
  const [copied, setCopied] = useState(false);
  const [pos, setPos] = useState({ right: 32, bottom: 32 });

  const abortRef = useRef<AbortController | null>(null);
  const dragState = useRef({ active: false, moved: false, startX: 0, startY: 0, startRight: 0, startBottom: 0 });
  const posRef = useRef(pos);
  posRef.current = pos;

  useEffect(() => {
    setSubtext(null);
    setInnerThoughts(null);
    setReply(null);
    setFlipSubtext(false);
    setFlipThoughts(false);
    setStep('input');
  }, [input]);

  const handleDragStart = useCallback((e: React.MouseEvent | React.TouchEvent) => {
    const p = posRef.current;
    dragState.current = {
      active: true,
      moved: false,
      startX: 'touches' in e ? e.touches[0].clientX : e.clientX,
      startY: 'touches' in e ? e.touches[0].clientY : e.clientY,
      startRight: p.right,
      startBottom: p.bottom,
    };
    e.preventDefault();
  }, []);

  useEffect(() => {
    const onMove = (e: MouseEvent | TouchEvent) => {
      if (!dragState.current.active) return;
      const cx = 'touches' in e ? e.touches[0].clientX : e.clientX;
      const cy = 'touches' in e ? e.touches[0].clientY : e.clientY;
      const dx = dragState.current.startX - cx;
      const dy = dragState.current.startY - cy;
      if (Math.abs(dx) > 3 || Math.abs(dy) > 3) {
        dragState.current.moved = true;
      }
      const maxRight = window.innerWidth - 100;
      const maxBottom = window.innerHeight - 100;
      setPos({
        right: Math.max(8, Math.min(maxRight, dragState.current.startRight + dx)),
        bottom: Math.max(8, Math.min(maxBottom, dragState.current.startBottom + dy)),
      });
    };
    const onEnd = () => {
      dragState.current.active = false;
    };
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onEnd);
    window.addEventListener('touchmove', onMove, { passive: false });
    window.addEventListener('touchend', onEnd);
    return () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onEnd);
      window.removeEventListener('touchmove', onMove);
      window.removeEventListener('touchend', onEnd);
    };
  }, []);

  const handleAvatarClick = useCallback(() => {
    if (dragState.current.moved) {
      dragState.current.moved = false;
      return;
    }
    if (isMinimized) {
      setIsMinimized(false);
      setIsOpen(true);
      return;
    }
    setIsOpen(prev => !prev);
  }, [isMinimized]);

  const handleTranslate = async () => {
    if (!input.trim()) return;
    if (!customApiKey) {
      setShowSettingsDialog(true);
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setIsTranslating(true);
    setSubtext(null);
    setInnerThoughts(null);
    setReply(null);

    try {
      const baseUrl = localStorage.getItem('api_base') || '';
      const provider = detectProvider(baseUrl);
      const roleMap: Record<string, string> = { peer: '平级同事', superior: '上级/领导', subordinate: '下属' };
      const roleText = roleMap[role] || '同事';
      const prompt = TRANSLATE_PROMPT.replace('{{text}}', input).replace('{{role}}', roleText);

      const result = await callLLM({
        provider,
        apiKey: customApiKey,
        baseUrl,
        model: customModelName || 'MiniMax-Text-01',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.8,
        signal: controller.signal,
      });

      setSubtext(result.subtext);
      setInnerThoughts(result.innerThoughts);
      setStep('result');
    } catch (error: any) {
      if (error.name === 'AbortError') return;
      console.error('Translate error:', error.message);
      setSubtext("翻译失败，这句段位太高！");
      setInnerThoughts("（大脑宕机中...）");
    } finally {
      abortRef.current = null;
      setIsTranslating(false);
    }
  };

  const modeLabels: Record<string, string> = { polite: '礼貌体面', sarcastic: '茶言茶语', direct: '正面硬刚' };

  const handleGenerate = async (selectedMode: Mode) => {
    if (!input.trim()) return;
    if (!customApiKey) {
      setShowSettingsDialog(true);
      return;
    }

    setSelectedModeLabel(modeLabels[selectedMode]);
    setIsGenerating(true);
    setReply(null);

    try {
      const baseUrl = localStorage.getItem('api_base') || '';
      const provider = detectProvider(baseUrl);
      const roleMap: Record<string, string> = { peer: '平级同事', superior: '上级/领导', subordinate: '下属' };
      const roleText = roleMap[role] || '同事';

      const promptTemplate: Record<string, string> = { polite: POLITE_PROMPT, sarcastic: SARCASTIC_PROMPT, direct: DIRECT_PROMPT };
      const template = promptTemplate[selectedMode] || POLITE_PROMPT;
      const prompt = template
        .replace('{{text}}', input)
        .replace('{{subtext}}', subtext || '')
        .replace('{{innerThoughts}}', innerThoughts || '')
        .replace('{{role}}', roleText);

      const result = await callLLM({
        provider,
        apiKey: customApiKey,
        baseUrl,
        model: customModelName || 'MiniMax-Text-01',
        messages: [{ role: 'user', content: prompt }],
        temperature: 0.7,
      });

      setReply(result.reply);
    } catch (error) {
      console.error(error);
      setReply("抱歉，对方防御太高，反击失败！请重试。");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCancelTranslate = () => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
  };

  const handleReset = () => {
    setInput('');
    setSubtext(null);
    setInnerThoughts(null);
    setReply(null);
  };

  const handleCopy = () => {
    if (reply) {
      navigator.clipboard.writeText(reply);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const openSettings = useCallback(() => {
    setTempApiKey(customApiKey);
    setTempModelName(customModelName);
    setTempApiBase(localStorage.getItem('api_base') || '');
    setIsOpen(false);
    setShowSettingsDialog(true);
  }, [customApiKey, customModelName]);

  const handleSaveSettings = () => {
    setCustomApiKey(tempApiKey);
    setCustomModelName(tempModelName);
    localStorage.setItem('gemini_api_key', tempApiKey);
    localStorage.setItem('gemini_model_name', tempModelName);
    localStorage.setItem('api_base', tempApiBase);
    setShowSettingsDialog(false);
  };

  const getModeStyles = (m: Mode) => {
    switch(m) {
      case 'polite': return { bg: 'bg-emerald-100/50', text: 'text-emerald-700', icon: <Shield className="w-4 h-4"/>, label: '礼貌体面', border: 'hover:border-emerald-300' };
      case 'sarcastic': return { bg: 'bg-indigo-100/50', text: 'text-indigo-700', icon: <VenetianMask className="w-4 h-4"/>, label: '茶言茶语', border: 'hover:border-indigo-300' };
      case 'direct': return { bg: 'bg-rose-100/50', text: 'text-rose-700', icon: <Flame className="w-4 h-4"/>, label: '正面硬刚', border: 'hover:border-rose-300' };
    }
  };

  return (
    <div className="font-sans selection:bg-indigo-200">

      {/* Floating Desk Pet Widget */}
      <div
        className="fixed z-50 flex flex-col items-end gap-1"
        style={{ right: pos.right, bottom: pos.bottom }}
      >

        {/* Chat / Input Panel */}
        <AnimatePresence>
          {isOpen && (
            <motion.div
              initial={{ opacity: 0, y: 20, scale: 0.9, transformOrigin: 'bottom right' }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              transition={{ type: 'spring', damping: 20, stiffness: 200 }}
              className={`bg-white/90 backdrop-blur-xl border border-white/40 shadow-2xl rounded-3xl w-[360px] md:w-[420px] flex flex-col overflow-hidden transition-all duration-300 ${step === 'result' ? 'h-[540px]' : 'h-[360px]'}`}
              style={{ boxShadow: '0 20px 40px -15px rgba(0,0,0,0.1)' }}
            >
              {/* Header */}
              <div className="bg-slate-900 px-5 py-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2 text-white">
                  <Zap className="w-5 h-5 text-yellow-400 fill-yellow-400" />
                  <span className="font-bold tracking-wide">职场嘴替神器</span>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => { setIsOpen(false); setIsMinimized(true); }}
                    className="text-slate-400 hover:text-white transition-colors"
                    title="最小化到图标"
                  >
                    <Minus className="w-5 h-5" />
                  </button>
                  <button
                    onClick={openSettings}
                    className="text-slate-400 hover:text-white transition-colors"
                    title="设置"
                  >
                    <Settings className="w-4 h-4" />
                  </button>
                  <button
                    onClick={() => setIsOpen(false)}
                    className="text-slate-400 hover:text-white transition-colors"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>
              </div>

              {/* Body */}
              <div className="p-6 relative flex-1 overflow-y-auto scrollbar-hide">

                <AnimatePresence mode="wait">
                  {step === 'input' ? (
                    <motion.div
                      key="step1"
                      initial={{ opacity: 0, x: -30 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: -30 }}
                      transition={{ duration: 0.25 }}
                    >
                      <div className="text-[14px] font-bold text-slate-500 uppercase tracking-wide mb-3">第一步：输入TA的原话</div>
                      <div className="flex items-center gap-1 mb-3">
                        <span className="text-[12px] font-bold text-slate-700 mr-1">TA是</span>
                        {([{ k: 'peer', v: '平级' }, { k: 'superior', v: '上级' }, { k: 'subordinate', v: '下属' }] as { k: Role; v: string }[]).map(({ k, v }) => (
                          <button key={k} onClick={() => setRole(k)}
                            className={`px-3 py-1 rounded-full text-[12px] font-medium transition-colors ${role === k ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-500 hover:bg-slate-200'}`}
                          >{v}</button>
                        ))}
                      </div>
                      <label className="block text-[12px] font-semibold text-slate-700 mb-2">TA说了啥？</label>
                      <textarea value={input} onChange={(e) => setInput(e.target.value)} placeholder="请输入"
                        className="w-full h-[130px] bg-slate-50 border-2 border-slate-100 focus:border-indigo-400 focus:bg-white/60 rounded-2xl p-4 text-sm resize-none outline-none transition-all placeholder:text-slate-400 scrollbar-hide"
                      />
                      <div className="flex items-center justify-end gap-2 mt-[10px]">
                        <button onClick={handleReset} disabled={!input.trim() && !subtext && !reply}
                          className="p-1.5 text-slate-400 hover:text-slate-600 hover:bg-slate-200 rounded-full transition-colors disabled:opacity-30" title="重置"
                        ><RotateCcw className="w-3.5 h-3.5" /></button>
                        {isTranslating ? (
                          <button onClick={handleCancelTranslate}
                            className="px-4 py-1.5 bg-amber-500 text-white rounded-full text-xs font-bold shadow-md hover:bg-amber-600 flex items-center gap-1.5 transition-colors"
                          >
                            <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1, ease: 'linear' }}><Sparkles className="w-3.5 h-3.5" /></motion.div>
                            取消
                          </button>
                        ) : (
                          <button onClick={handleTranslate} disabled={!input.trim()}
                            className="px-4 py-1.5 bg-indigo-600 text-white rounded-full text-xs font-bold shadow-md hover:bg-indigo-700 disabled:opacity-50 flex items-center gap-1.5 transition-colors"
                          >
                            <VenetianMask className="w-3.5 h-3.5" />
                            翻译潜台词
                          </button>
                        )}
                      </div>
                    </motion.div>
                  ) : (
                    <motion.div
                      key="step2"
                      initial={{ opacity: 0, x: 30 }}
                      animate={{ opacity: 1, x: 0 }}
                      exit={{ opacity: 0, x: 30 }}
                      transition={{ duration: 0.25 }}
                      className="flex flex-col gap-4"
                    >
                      <button onClick={() => setStep('input')}
                        className="flex items-center gap-1 text-xs text-slate-400 hover:text-indigo-500 transition-colors mb-2"
                      ><ArrowLeft className="w-4 h-4" /><span>返回修改原话</span></button>
                      <div className="bg-slate-50 border border-slate-100 rounded-xl px-4 py-3 text-sm text-slate-600 leading-relaxed">
                        {input}
                      </div>

                      {/* 揭秘潜台词 */}
                      <div className="text-[14px] font-bold text-slate-500 uppercase tracking-wide mt-2">第二步：揭秘内心独白</div>
                      <div className="flex flex-col gap-3">
                        {subtext && (
                          <div className="flip-card cursor-pointer select-none" onClick={() => setFlipSubtext(!flipSubtext)}>
                            <motion.div animate={{ rotateY: flipSubtext ? 180 : 0 }} transition={{ duration: 0.4 }} className="flip-inner">
                              <div className="flip-front bg-yellow-50 border border-yellow-200 rounded-xl p-3 text-sm flex gap-3 items-center">
                                <span className="text-xl leading-none">🤔</span>
                                <span className="font-bold text-yellow-800 text-xs">查看TA的潜台词</span>
                              </div>
                              <div className="flip-back bg-yellow-50 border border-yellow-200 rounded-xl p-3 text-sm flex gap-3 items-start">
                                <span className="text-xl leading-none">🤔</span>
                                <div>
                                  <div className="font-bold text-yellow-800 text-xs mb-1">TA的潜台词</div>
                                  <div className="text-yellow-900 leading-snug">{subtext}</div>
                                </div>
                              </div>
                            </motion.div>
                          </div>
                        )}
                        {innerThoughts && (
                          <div className="flip-card cursor-pointer select-none" onClick={() => setFlipThoughts(!flipThoughts)}>
                            <motion.div animate={{ rotateY: flipThoughts ? 180 : 0 }} transition={{ duration: 0.4 }} className="flip-inner">
                              <div className="flip-front bg-purple-50 border border-purple-200 rounded-xl p-3 text-sm flex gap-3 items-center">
                                <span className="text-xl leading-none">🌋</span>
                                <span className="font-bold text-purple-800 text-xs">查看我的内心戏</span>
                              </div>
                              <div className="flip-back bg-purple-50 border border-purple-200 rounded-xl p-3 text-sm flex gap-3 items-start">
                                <span className="text-xl leading-none">🌋</span>
                                <div>
                                  <div className="font-bold text-purple-800 text-xs mb-1">我的内心戏</div>
                                  <div className="text-purple-900 leading-snug">{innerThoughts}</div>
                                </div>
                              </div>
                            </motion.div>
                          </div>
                        )}
                      </div>

                      {/* 反击模式 */}
                      <div className="text-[14px] font-bold text-slate-500 uppercase tracking-wide">第三步 回复话术</div>
                      <div className="grid grid-cols-3 gap-2">
                        {(['polite', 'sarcastic', 'direct'] as Mode[]).map((m) => {
                          const styles = getModeStyles(m);
                          return (
                            <button key={m} onClick={() => handleGenerate(m)} disabled={!input.trim() || isGenerating}
                              className={`flex flex-col items-center justify-center gap-2 p-3 rounded-xl border-2 border-transparent transition-all disabled:opacity-50 disabled:cursor-not-allowed ${styles.bg} ${styles.text} ${styles.border}`}
                            >{styles.icon}<span className="font-bold text-xs">{styles.label}</span></button>
                          );
                        })}
                      </div>

                      {/* 回复结果 */}
                      <AnimatePresence>
                        {(isGenerating || reply) && (
                          <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}
                            className="border-t-2 border-dashed border-slate-100 pt-4"
                          >
                            <div className="bg-slate-50 rounded-2xl p-4 border border-slate-100">
                              {isGenerating ? (
                                <div className="flex items-center gap-2 text-slate-500 font-medium text-sm py-2">
                                  <motion.div animate={{ rotate: 360 }} transition={{ repeat: Infinity, duration: 1, ease: 'linear' }}>
                                    <Sparkles className="w-4 h-4 text-indigo-500" />
                                  </motion.div>
                                  正在光速组织语言...
                                </div>
                              ) : (
                                reply && (<>
                                  <div className="text-xs font-bold text-slate-500 mb-2">{selectedModeLabel}</div>
                                  <div className="text-sm text-slate-800 leading-relaxed mb-4">{reply}</div>
                                  <div className="flex justify-end">
                                    <button onClick={handleCopy}
                                      className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold text-slate-700 hover:bg-slate-50 transition-colors shadow-sm"
                                    >{copied ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}{copied ? '已复制' : '一键复制'}</button>
                                  </div>
                                </>)
                              )}
                            </div>
                          </motion.div>
                        )}
                      </AnimatePresence>
                    </motion.div>
                  )}
                </AnimatePresence>

              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Pet Avatar */}
        <div className="relative flex items-center gap-3">
          {/* Avatar Container */}
          <motion.button
            whileHover={{ scale: 1.05 }}
            whileTap={{ scale: 0.95 }}
            onMouseDown={handleDragStart}
            onTouchStart={handleDragStart}
            onClick={handleAvatarClick}
                        className="relative cursor-grab active:cursor-grabbing transition-all duration-300"
            style={{ width: isMinimized ? 48 : 100, height: isMinimized ? 48 : 100 }}
          >
            {/* The Image */}
            <img
              src={idleAvatar}
              alt="Desk Pet"
              className="w-full h-full object-contain"
            />

          </motion.button>

        </div>
      </div>

      {/* Settings Dialog */}
      <AnimatePresence>
        {showSettingsDialog && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-[60] flex items-center justify-center bg-black/30 backdrop-blur-sm"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              transition={{ type: 'spring', damping: 20, stiffness: 200 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-white rounded-3xl shadow-2xl w-[360px] overflow-hidden"
            >
              <div className="bg-slate-900 px-5 py-2.5 flex items-center justify-between">
                <div className="flex items-center gap-2 text-white">
                  <Settings className="w-5 h-5" />
                  <span className="font-bold tracking-wide">设置</span>
                </div>
                <button
                  onClick={() => setShowSettingsDialog(false)}
                  className="text-slate-400 hover:text-white transition-colors"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <div className="p-6 flex flex-col gap-5">
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-2">API 地址（可选）</label>
                  <input
                    type="text"
                    value={tempApiBase}
                    onChange={(e) => setTempApiBase(e.target.value)}
                    placeholder="https://api.minimax.chat/v1"
                    className="w-full bg-slate-50 border border-slate-200 focus:border-indigo-400 rounded-xl px-3 py-2 text-sm outline-none transition-all"
                  />
                  <p className="text-[10px] text-slate-400 mt-1">OpenAI 兼容接口地址，留空则使用环境变量 API_BASE 的值</p>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-2">模型名称</label>
                  <input
                    type="text"
                    value={tempModelName}
                    onChange={(e) => setTempModelName(e.target.value)}
                    placeholder="模型名称"
                    className="w-full bg-slate-50 border border-slate-200 focus:border-indigo-400 rounded-xl px-3 py-2 text-sm outline-none transition-all"
                  />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 mb-2">API Key</label>
                  <input
                    type="password"
                    value={tempApiKey}
                    onChange={(e) => setTempApiKey(e.target.value)}
                    placeholder="输入你的 API Key..."
                    className="w-full bg-slate-50 border border-slate-200 focus:border-indigo-400 rounded-xl px-3 py-2 text-sm outline-none transition-all"
                  />
                </div>
                <button
                  onClick={handleSaveSettings}
                  className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl font-bold text-sm transition-colors"
                >
                  保存
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
