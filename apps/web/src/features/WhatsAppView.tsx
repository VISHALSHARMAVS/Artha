import React, { useState, useEffect, useRef } from 'react';
import { api, WhatsAppStatus, WhatsAppSimulateResponse, formatPaise } from '../lib/api';
import { ArthaGlyph } from '../components/brand/ArthaLogo';

interface ChatMessage {
  id: string;
  sender: 'user' | 'bot';
  text: string;
  timestamp: string;
  transaction?: WhatsAppSimulateResponse['result']['transaction'];
}

interface WhatsAppViewProps {
  onTransactionLogged?: () => void;
}

export const WhatsAppView: React.FC<WhatsAppViewProps> = ({ onTransactionLogged }) => {
  const [status, setStatus] = useState<WhatsAppStatus | null>(null);
  const [phoneNumberInput, setPhoneNumberInput] = useState('');
  const [isLinking, setIsLinking] = useState(false);
  const [linkError, setLinkError] = useState<string | null>(null);
  const [pendingLink, setPendingLink] = useState<Awaited<ReturnType<typeof api.linkWhatsAppPhone>> | null>(null);
  const [linkSuccess, setLinkSuccess] = useState<string | null>(null);


  // Simulator State
  const [messages, setMessages] = useState<ChatMessage[]>([
    {
      id: 'welcome',
      sender: 'bot',
      text: `👋 *Welcome to Artha WhatsApp Assistant!*\n\nSimply text how you spend in natural Indian English or Hinglish:\n• *"Spent 450 at Starbucks"*\n• *"Petrol 2000"*\n• *"Swiggy 540"*\n• *"Balance"* to check safe-to-spend\n\nTry sending a message below!`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    },
  ]);
  const [inputMessage, setInputMessage] = useState('');
  const [isSimulating, setIsSimulating] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  const fetchStatus = async (initializePhone = false) => {
    try {
      const data = await api.getWhatsAppStatus();
      setStatus(data);
      if (initializePhone && data.phone_number) {
        const cleanDigits = data.phone_number.replace(/\D/g, '').slice(-10);
        setPhoneNumberInput((previous) => previous || cleanDigits);
      }
    } catch (err: unknown) {
      console.warn('Could not fetch WhatsApp status:', err);
    }
  };

  const botPhone = status?.bot_phone;
  const chatLink = pendingLink && botPhone && /^[1-9]\d{7,14}$/.test(botPhone)
    ? `https://wa.me/${botPhone}?text=${encodeURIComponent('LINK ' + pendingLink.verification_code)}`
    : '';

  useEffect(() => {
    void fetchStatus(true);
  }, []);

  useEffect(() => {
    if (!pendingLink) return;
    if (status?.whatsapp_linked && status.phone_number === pendingLink.phone_number) {
      setPendingLink(null);
      setLinkError(null);
      setLinkSuccess(`WhatsApp number ${status.phone_number} is verified and active.`);
      return;
    }

    const expiresIn = Date.parse(pendingLink.expires_at) - Date.now();
    const expire = () => {
      setPendingLink(null);
      setLinkSuccess(null);
      setLinkError('Verification window expired. Refresh the page if you already sent the code, or request a new code.');
    };
    if (!Number.isFinite(expiresIn) || expiresIn <= 0) {
      expire();
      return;
    }

    const refreshTimer = window.setInterval(() => {
      if (!document.hidden) void fetchStatus();
    }, 15000);
    const expiryTimer = window.setTimeout(expire, expiresIn);
    const refreshOnReturn = () => {
      if (!document.hidden) void fetchStatus();
    };
    document.addEventListener('visibilitychange', refreshOnReturn);
    return () => {
      window.clearInterval(refreshTimer);
      window.clearTimeout(expiryTimer);
      document.removeEventListener('visibilitychange', refreshOnReturn);
    };
  }, [pendingLink, status?.whatsapp_linked, status?.phone_number]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  const handleLinkPhone = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanDigits = phoneNumberInput.replace(/\D/g, '');
    if (cleanDigits.length !== 10) {
      setLinkError('Please enter a valid 10-digit mobile number.');
      return;
    }

    setIsLinking(true);
    setLinkError(null);
    setLinkSuccess(null);
    setPendingLink(null);

    try {
      const res = await api.linkWhatsAppPhone(cleanDigits);
      setPendingLink(res);
      setLinkSuccess(null);
      await fetchStatus();
    } catch (err: any) {
      setLinkError(err.message || 'Failed to link phone number');
    } finally {
      setIsLinking(false);
    }
  };

  const handleSendMessage = async (textToSend?: string) => {
    const text = textToSend || inputMessage;
    if (!text.trim() || isSimulating) return;

    if (!status?.whatsapp_linked) {
      setMessages((prev) => [...prev, {
        id: 'bot_err_' + Date.now(),
        sender: 'bot',
        text: 'Verify your WhatsApp number in the link panel before using the simulator.',
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      }]);
      return;
    }

    const userMsgId = 'usr_' + Date.now();
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    // Append User Message
    const userMsg: ChatMessage = {
      id: userMsgId,
      sender: 'user',
      text: text.trim(),
      timestamp: nowTime,
    };

    setMessages((prev) => [...prev, userMsg]);
    if (!textToSend) setInputMessage('');
    setIsSimulating(true);

    try {
      const res = await api.simulateWhatsAppMessage(text.trim());
      
      const botMsg: ChatMessage = {
        id: 'bot_' + Date.now(),
        sender: 'bot',
        text: res.result.replyMessage,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        transaction: res.result.transaction,
      };

      setMessages((prev) => [...prev, botMsg]);

      // If ledger changed, notify parent to refresh balances & transactions
      if (
        ['TRANSACTION_RECORDED', 'BATCH_TRANSACTIONS_RECORDED', 'TRANSACTION_UNDONE', 'SPLIT_RECORDED', 'SPLIT_SETTLED'].includes(res.result.action) &&
        onTransactionLogged
      ) {
        onTransactionLogged();
      }
    } catch (err: any) {
      const errorMsg: ChatMessage = {
        id: 'bot_err_' + Date.now(),
        sender: 'bot',
        text: `⚠️ System error processing message: ${err.message}`,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setIsSimulating(false);
    }
  };

  const quickPrompts = [
    'Spent 450 at Starbucks',
    'Petrol 2000',
    'Paid 1.5k for groceries',
    'Swiggy dinner 620',
    'Balance',
    'Received 75000 salary',
  ];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-slate-200 dark:border-[#313131] pb-5">
        <div>
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center justify-center w-8 h-8 rounded-full bg-emerald-500/10 text-emerald-500 font-semibold text-lg">
              💬
            </span>
            <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-white">
              WhatsApp Conversational Ledger
            </h1>
          </div>
          <p className="text-slate-600 dark:text-slate-400 text-sm mt-1">
            Log expenses in 1 second via natural WhatsApp messages. No app opening required.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {status?.integration_status === 'READY' || (status?.whatsapp_linked && status?.has_api_credentials) ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              WhatsApp Ready (+{status.phone_number})
            </span>
          ) : status?.whatsapp_linked ? (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-amber-500/10 text-amber-400 border border-amber-500/20" title="Phone linked. Inbound simulation active. Live Meta Cloud token pending on server.">
              <span className="w-2 h-2 rounded-full bg-amber-400"></span>
              Linked (+{status.phone_number}) • Server Token Pending
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-medium bg-slate-500/10 text-slate-400 border border-slate-500/20">
              <span className="w-2 h-2 rounded-full bg-slate-400"></span>
              WhatsApp Not Linked
            </span>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Link Phone Number & Setup Guidance */}
        <div className="lg:col-span-5 space-y-6">
          {/* Card 1: Link Phone */}
          <div className="bg-white dark:bg-[#1F1F1F] border border-slate-200 dark:border-[#313131] rounded-xl p-5 shadow-sm">
            <h2 className="text-base font-semibold text-slate-900 dark:text-white mb-1">
              Link Your WhatsApp Number
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mb-4">
              Enter your mobile number to start verification. Messages from it will log to your private ledger after you confirm the code from WhatsApp.
            </p>

            <form onSubmit={handleLinkPhone} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  Mobile Number
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2.5 text-slate-400 dark:text-slate-500 text-sm font-medium">
                    +91
                  </span>
                  <input
                    type="tel"
                    placeholder="9876543210"
                    value={phoneNumberInput}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '');
                      setPhoneNumberInput(digits.length > 10 ? digits.slice(-10) : digits);
                    }}
                    className="w-full pl-12 pr-4 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-lg text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500 font-mono"
                    maxLength={10}
                  />
                </div>
              </div>

              {linkError && (
                <div className="p-2.5 rounded-lg bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-800 text-rose-600 dark:text-rose-400 text-xs">
                  {linkError}
                </div>
              )}

              {pendingLink && (
                <div role="status" className="p-2.5 rounded-lg bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 text-xs space-y-2">
                  <p>{pendingLink.message}</p>
                  {chatLink ? (
                    <a className="block underline" href={chatLink} target="_blank" rel="noreferrer">Open Artha in WhatsApp</a>
                  ) : (
                    <p>Bot number is unavailable here. Send the LINK code above manually to your configured Artha bot, or contact support if you do not know its number.</p>
                  )}
                  <button type="button" className="underline" onClick={() => void fetchStatus()}>Refresh verification status</button>
                </div>
              )}

              {linkSuccess && (
                <div role="status" className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-600 dark:text-emerald-400 text-xs">
                  {linkSuccess}
                </div>
              )}

              <button
                type="submit"
                disabled={isLinking}
                className="w-full py-2.5 px-4 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold tracking-wide transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {isLinking ? 'Preparing verification...' : status?.whatsapp_linked ? 'Update WhatsApp Number' : 'Link WhatsApp Number'}
              </button>
            </form>
          </div>

          {/* Card 2: How to Text Artha / Command Cheatsheet */}
          <div className="bg-white dark:bg-[#1F1F1F] border border-slate-200 dark:border-[#313131] rounded-xl p-5 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="text-emerald-500 text-base">⚡</span>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                  How to Text Artha
                </h2>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-full font-medium bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                Natural Language
              </span>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
              Log transactions as fast as texting a friend. Send single lines, Hinglish phrasing, or split bills. Click any prompt to try it in the live simulator:
            </p>

            <div className="space-y-2">
              <div
                onClick={() => handleSendMessage('Spent 450 at Starbucks')}
                className="group p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-emerald-500/50 bg-slate-50/60 dark:bg-[#181818] cursor-pointer transition-all"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800 dark:text-slate-200 group-hover:text-emerald-500">
                    "Spent 450 at Starbucks"
                  </span>
                  <span className="text-[10px] text-slate-400">Expense →</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">Auto-categorized into Food & Dining</p>
              </div>

              <div
                onClick={() => handleSendMessage('Paid 1800 for dinner split with Rohit and Neha')}
                className="group p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-emerald-500/50 bg-slate-50/60 dark:bg-[#181818] cursor-pointer transition-all"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800 dark:text-slate-200 group-hover:text-emerald-500">
                    "Paid 1800 for dinner split with Rohit and Neha"
                  </span>
                  <span className="text-[10px] text-slate-400">Bill Split →</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">Logs ₹600 personal share & tracks ₹1,200 receivables</p>
              </div>

              <div
                onClick={() => handleSendMessage('Petrol 2000 from ICICI credit card')}
                className="group p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-emerald-500/50 bg-slate-50/60 dark:bg-[#181818] cursor-pointer transition-all"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800 dark:text-slate-200 group-hover:text-emerald-500">
                    "Petrol 2000 from ICICI credit card"
                  </span>
                  <span className="text-[10px] text-slate-400">Card Routing →</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">Updates credit card liability & accounts payable</p>
              </div>

              <div
                onClick={() => handleSendMessage('Safe to spend')}
                className="group p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-emerald-500/50 bg-slate-50/60 dark:bg-[#181818] cursor-pointer transition-all"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800 dark:text-slate-200 group-hover:text-emerald-500">
                    "Safe to spend" or "Balance"
                  </span>
                  <span className="text-[10px] text-slate-400">Telemetry →</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">Calculates liquid cash minus upcoming obligations</p>
              </div>

              <div
                onClick={() => handleSendMessage('undo')}
                className="group p-2.5 rounded-lg border border-slate-200 dark:border-slate-800 hover:border-emerald-500/50 bg-slate-50/60 dark:bg-[#181818] cursor-pointer transition-all"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-800 dark:text-slate-200 group-hover:text-emerald-500">
                    "undo" or "delete last"
                  </span>
                  <span className="text-[10px] text-slate-400">Reversal →</span>
                </div>
                <p className="text-[11px] text-slate-500 mt-0.5">Instantly rolls back the latest transaction</p>
              </div>
            </div>

            {/* Quick 1-click WhatsApp Action */}
            {status?.bot_phone && <a href={`https://wa.me/${status.bot_phone}`} target="_blank" rel="noreferrer"
              className="block text-center text-emerald-600">Chat with Artha on WhatsApp</a>}
          </div>
        </div>

        {/* Right Column: Interactive WhatsApp Chat Simulator */}
        <div className="lg:col-span-7">
          <div className="bg-[#0b141a] border border-border-default rounded-2xl overflow-hidden shadow-xl flex flex-col h-[640px]">
            {/* WhatsApp Header Mockup */}
            <div className="bg-[#202c33] px-4 py-3 flex items-center justify-between border-b border-[#2a3942]">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-[#111b21] border border-[#2a3942] flex items-center justify-center shadow-inner">
                  <ArthaGlyph size={26} variant="mono-green" withPulse={false} />
                </div>
                <div>
                  <h3 className="text-sm font-semibold text-[#e9edef] flex items-center gap-1.5">
                    Artha Finance Bot
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-400 font-normal">
                      Verified
                    </span>
                  </h3>
                  <p className="text-[11px] text-[#8696a0]">
                    Online • Institutional Expense Engine
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs text-[#8696a0]">
                <span className="hidden sm:inline">In-App Live Sandbox</span>
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500"></span>
              </div>
            </div>

            {/* Quick Sample Prompts Bar */}
            <div className="bg-[#111b21] px-3 py-2 border-b border-[#222d34] flex items-center gap-2 overflow-x-auto no-scrollbar">
              <span className="text-[11px] text-[#8696a0] font-medium whitespace-nowrap pl-1">
                Quick test:
              </span>
              {quickPrompts.map((prompt) => (
                <button
                  key={prompt}
                  onClick={() => handleSendMessage(prompt)}
                  disabled={isSimulating}
                  className="text-[11px] bg-[#202c33] hover:bg-[#2a3942] text-[#d1d7db] px-2.5 py-1 rounded-full whitespace-nowrap transition-colors border border-[#2a3942]/60"
                >
                  {prompt}
                </button>
              ))}
            </div>

            {/* Chat Messages Body */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[#0b141a] bg-opacity-95">
              {messages.map((msg) => {
                const isUser = msg.sender === 'user';
                return (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[85%] sm:max-w-[75%] rounded-lg px-3.5 py-2.5 text-xs shadow-sm ${
                        isUser
                          ? 'bg-[#005c4b] text-[#e9edef] rounded-tr-none'
                          : 'bg-[#202c33] text-[#d1d7db] rounded-tl-none border border-[#2a3942]/40'
                      }`}
                    >
                      {/* Message Content */}
                      <div className="whitespace-pre-line leading-relaxed font-sans">
                        {msg.text.split('\n').map((line, idx) => {
                          // Handle bold formatting (*text*)
                          const parts = line.split(/(\*[^*]+\*)/g);
                          return (
                            <div key={idx} className={idx > 0 ? 'mt-1' : ''}>
                              {parts.map((p, pIdx) => {
                                if (p.startsWith('*') && p.endsWith('*')) {
                                  return (
                                    <strong key={pIdx} className="font-semibold text-white">
                                      {p.slice(1, -1)}
                                    </strong>
                                  );
                                }
                                if (p.startsWith('_') && p.endsWith('_')) {
                                  return (
                                    <span key={pIdx} className="text-[#8696a0] opacity-90">
                                      {p.slice(1, -1)}
                                    </span>
                                  );
                                }
                                return p;
                              })}
                            </div>
                          );
                        })}
                      </div>

                      {/* Transaction Meta Card if logged */}
                      {msg.transaction && (
                        <div className="mt-2 pt-2 border-t border-white/10 flex items-center justify-between text-[11px] text-emerald-300">
                          <span>Auto-Categorized: {msg.transaction.categoryName || 'General'}</span>
                          <span className="font-mono font-medium">
                            {formatPaise(msg.transaction.amountPaise)}
                          </span>
                        </div>
                      )}

                      {/* Timestamp & Read Receipt */}
                      <div className="flex items-center justify-end gap-1 mt-1 text-[10px] text-[#8696a0]">
                        <span>{msg.timestamp}</span>
                        {isUser && (
                          <span className="text-[#53bdeb] font-bold">✓✓</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}

              {isSimulating && (
                <div className="flex items-center gap-2 caption-4 text-[#8696a0] px-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#8696a0] animate-bounce"></span>
                  <span className="w-1.5 h-1.5 rounded-full bg-[#8696a0] animate-bounce delay-100"></span>
                  <span className="w-1.5 h-1.5 rounded-full bg-[#8696a0] animate-bounce delay-200"></span>
                  Artha bot is thinking & categorizing...
                </div>
              )}

              <div ref={chatEndRef} />
            </div>

            {/* Chat Input Bar */}
            <div className="bg-[#202c33] p-3 border-t border-[#2a3942]">
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleSendMessage();
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  placeholder="Type an expense e.g. 'Coffee 220' or 'Uber 350 to airport'..."
                  value={inputMessage}
                  onChange={(e) => setInputMessage(e.target.value)}
                  disabled={isSimulating}
                  className="flex-1 bg-[#2a3942] border-0 rounded-lg px-4 py-2.5 text-xs text-[#e9edef] placeholder:text-[#8696a0] focus:outline-none focus:ring-1 focus:ring-emerald-500 font-sans"
                />

                <button
                  type="submit"
                  disabled={isSimulating || !inputMessage.trim()}
                  className="w-10 h-10 rounded-full bg-[#00a884] hover:bg-[#008f6f] text-white flex items-center justify-center transition-colors disabled:opacity-40 disabled:hover:bg-[#00a884]"
                  title={
                    isSimulating
                      ? 'Artha assistant is processing...'
                      : !inputMessage.trim()
                      ? 'Type an expense note or query to send'
                      : 'Send message to assistant'
                  }
                  aria-label={
                    isSimulating
                      ? 'Processing'
                      : !inputMessage.trim()
                      ? 'Type an expense to enable send'
                      : 'Send message'
                  }
                >
                  <svg className="w-5 h-5 translate-x-0.5" fill="currentColor" viewBox="0 0 24 24">
                    <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
                  </svg>
                </button>
              </form>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
