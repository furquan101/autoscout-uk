import React, { useState, useRef } from 'react';
import { X } from 'lucide-react';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const SPAM_RE = /http[s]?:\/\/|www\.|<[a-z]|viagra|casino|crypto|bitcoin|click here|free money/i;

function validateEmail(email: string): string {
  if (!email.trim()) return 'Email is required.';
  if (!EMAIL_RE.test(email.trim())) return 'Please enter a valid email address.';
  return '';
}

function validateMessage(message: string): string {
  if (!message.trim()) return 'Message is required.';
  if (message.trim().length < 10) return 'Message is too short.';
  if (message.length > 2000) return 'Message is too long (max 2000 characters).';
  if (SPAM_RE.test(message)) return 'Your message was flagged as spam. Please remove any links.';
  return '';
}

const FeedbackModal: React.FC<{ type: 'feedback' | 'contact'; onClose: () => void }> = ({ type, onClose }) => {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [message, setMessage] = useState('');
  const [errors, setErrors] = useState<{ name?: string; email?: string; message?: string }>({});
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const honeypotRef = useRef<HTMLInputElement>(null);
  const startTime = useRef(Date.now());

  const validate = () => {
    const e: typeof errors = {};
    if (!name.trim()) e.name = 'Name is required.';
    else if (name.trim().length < 2) e.name = 'Name is too short.';
    const emailErr = validateEmail(email);
    if (emailErr) e.email = emailErr;
    const msgErr = validateMessage(message);
    if (msgErr) e.message = msgErr;
    return e;
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    // Honeypot — bots fill hidden fields
    if (honeypotRef.current?.value) return;
    // Time check — humans take >2s to fill a form
    if (Date.now() - startTime.current < 2000) return;

    const errs = validate();
    if (Object.keys(errs).length > 0) { setErrors(errs); return; }

    setSubmitting(true);
    try {
      const BACKEND_URL = (import.meta as any).env?.VITE_BACKEND_URL || 'http://localhost:3001/api';
      await fetch(`${BACKEND_URL}/feedback`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, name: name.trim(), email: email.trim(), message: message.trim() }),
      });
    } catch {}
    setSubmitted(true);
    setSubmitting(false);
  };

  const canSubmit = name.trim() && email.trim() && message.trim() && !submitting;

  const fieldClass = (err?: string) =>
    `w-full border rounded-lg px-3 py-2 text-sm focus:outline-none transition-colors ${err ? 'border-red-300 focus:border-red-400' : 'border-gray-200 focus:border-[#1836b2]'}`;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40" onClick={onClose}>
      <div className="bg-white rounded-2xl w-full max-w-md shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="px-6 pt-6 pb-2 flex items-center justify-between">
          <h3 className="text-lg font-bold text-gray-900">{type === 'contact' ? 'Contact us' : 'Give feedback'}</h3>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-600 transition-colors"><X size={20} /></button>
        </div>
        {submitted ? (
          <div className="px-6 py-8 text-center">
            <p className="text-gray-700 font-medium mb-1">Thanks — we've got your message.</p>
            <p className="text-gray-400 text-sm">We read everything sent in.</p>
            <button onClick={onClose} className="mt-5 bg-[#1836b2] text-white px-5 py-2 rounded-lg text-sm font-medium">Close</button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="px-6 pb-6 pt-4 space-y-4">
            {/* Honeypot — hidden from real users */}
            <input ref={honeypotRef} type="text" name="website" tabIndex={-1} aria-hidden="true" className="hidden" autoComplete="off" />

            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Name</label>
              <input
                value={name}
                onChange={e => { setName(e.target.value); setErrors(err => ({ ...err, name: undefined })); }}
                className={fieldClass(errors.name)}
                placeholder="Your name"
              />
              {errors.name && <p className="text-xs text-red-500 mt-1">{errors.name}</p>}
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Email</label>
              <input
                type="email"
                value={email}
                onChange={e => { setEmail(e.target.value); setErrors(err => ({ ...err, email: undefined })); }}
                onBlur={() => { const msg = validateEmail(email); if (msg) setErrors(err => ({ ...err, email: msg })); }}
                className={fieldClass(errors.email)}
                placeholder="your@email.com"
              />
              {errors.email && <p className="text-xs text-red-500 mt-1">{errors.email}</p>}
            </div>
            <div>
              <label className="block text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1">Message</label>
              <textarea
                value={message}
                onChange={e => { setMessage(e.target.value); setErrors(err => ({ ...err, message: undefined })); }}
                rows={4}
                className={`${fieldClass(errors.message)} resize-none`}
                placeholder={type === 'contact' ? 'How can we help?' : 'What could we do better?'}
              />
              <div className="flex justify-between items-center mt-0.5">
                {errors.message ? <p className="text-xs text-red-500">{errors.message}</p> : <span />}
                <p className={`text-[11px] ${message.length > 1800 ? 'text-orange-400' : 'text-gray-400'}`}>{message.length}/2000</p>
              </div>
            </div>
            <button type="submit" disabled={!canSubmit} className={`w-full py-3 rounded-lg text-sm font-semibold transition-colors ${canSubmit ? 'bg-[#1836b2] text-white hover:bg-[#132c8e]' : 'bg-gray-200 text-gray-400 cursor-not-allowed'}`}>
              {submitting ? 'Sending…' : 'Send'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};

const SiteFooter: React.FC = () => {
  const [feedbackModal, setFeedbackModal] = useState<'feedback' | 'contact' | null>(null);

  return (
    <>
      <div className="bg-gray-50 border-t border-gray-200 mt-16">
        <div className="max-w-[1600px] mx-auto px-6 pt-10 pb-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-8 text-sm mb-10">
            <div>
              <div className="flex items-center gap-1 mb-4">
                <div className="bg-[#1c3c95] text-white p-1 rounded-sm">
                  <span className="font-bold italic text-base tracking-tighter">Auto</span>
                </div>
                <span className="font-bold text-base text-[#1c3c95] italic tracking-tighter">Scout</span>
              </div>
              <p className="text-gray-500 text-xs leading-relaxed">
                Used car buying advice backed by 33 million DVSA MOT tests and real UK market data.
              </p>
            </div>
            <div>
              <h4 className="font-bold text-gray-900 mb-3">Buying Guides</h4>
              <ul className="space-y-2 text-gray-600">
                <li><a href="/guides/check-paperwork" className="hover:text-[#1c3c95] transition-colors">Check the paperwork</a></li>
                <li><a href="/guides/daylight-inspection" className="hover:text-[#1c3c95] transition-colors">Inspection guide</a></li>
                <li><a href="/guides/mileage" className="hover:text-[#1c3c95] transition-colors">Mileage guide</a></li>
                <li><a href="/guides/reliability-data" className="hover:text-[#1c3c95] transition-colors">MOT reliability data</a></li>
              </ul>
            </div>
            <div>
              <h4 className="font-bold text-gray-900 mb-3">Browse</h4>
              <ul className="space-y-2 text-gray-600">
                <li><a href="/cars" className="hover:text-[#1c3c95] transition-colors">All car guides</a></li>
                <li><a href="/budget-recommendations" className="hover:text-[#1c3c95] transition-colors">Cars by budget</a></li>
                <li><a href="/#top-used-cars" className="hover:text-[#1c3c95] transition-colors">Top used cars</a></li>
                <li><a href="/#top-electric" className="hover:text-[#1c3c95] transition-colors">Top electric cars</a></li>
                <li><a href="/#cars-to-avoid" className="hover:text-[#1c3c95] transition-colors">Poor performers</a></li>
              </ul>
            </div>
            <div>
              <h4 className="font-bold text-gray-900 mb-3">Resources</h4>
              <ul className="space-y-2 text-gray-600">
                <li><a href="/#faq" className="hover:text-[#1c3c95] transition-colors">Car buying FAQ</a></li>
                <li><a href="/" className="hover:text-[#1c3c95] transition-colors">Search cars</a></li>
                <li><a href="/#buying-guides" className="hover:text-[#1c3c95] transition-colors">How to buy smarter</a></li>
                <li><button onClick={() => setFeedbackModal('contact')} className="hover:text-[#1c3c95] transition-colors text-left">Contact us</button></li>
                <li><button onClick={() => setFeedbackModal('feedback')} className="hover:text-[#1c3c95] transition-colors text-left">Give feedback</button></li>
              </ul>
            </div>
          </div>
          <div className="border-t border-gray-200 pt-6 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-1 sm:gap-3 text-xs text-gray-400">
            <p>© 2026 AutoScout</p>
            <p>Designed and made by <a href="https://furquan101.com" target="_blank" rel="noopener noreferrer" className="hover:text-[#1c3c95] transition-colors">Furquan Ahmad</a></p>
          </div>
        </div>
      </div>

      {feedbackModal && <FeedbackModal type={feedbackModal} onClose={() => setFeedbackModal(null)} />}
    </>
  );
};

export default SiteFooter;
