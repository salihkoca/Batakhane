import { useEffect, useRef, useState } from 'react';
import type { RoomView } from '../../server/rooms';
import type { Run } from './socket';

function time(ms: number) {
  return new Date(ms).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' });
}

/** Oda sohbeti. "panel": lobide sabit kutu. "float": masada açılıp kapanan pencere. */
export function Chat({ view, run, mode }: { view: RoomView; run: Run; mode: 'panel' | 'float' }) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(mode === 'panel');
  const [toast, setToast] = useState<RoomView['chat'][number] | null>(null);
  const seen = useRef(view.chat.length ? view.chat[view.chat.length - 1].id : 0);
  const [unread, setUnread] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const last = view.chat[view.chat.length - 1];

  // Yeni mesaj: açıksa aşağı kaydır, kapalıysa okunmamış say ve kısa süre göster.
  useEffect(() => {
    if (!last || last.id <= seen.current) return;
    const fresh = view.chat.filter((m) => m.id > seen.current && m.playerId !== view.me);
    seen.current = last.id;
    if (open) return;
    if (fresh.length) {
      setUnread((u) => u + fresh.length);
      setToast(fresh[fresh.length - 1]);
      const t = setTimeout(() => setToast(null), 4000);
      return () => clearTimeout(t);
    }
  }, [last?.id]);

  useEffect(() => {
    if (open) {
      setUnread(0);
      setToast(null);
      listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
    }
  }, [open, last?.id]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    const res = await run('room:chat', { text: t });
    if (res.ok) setText('');
  };

  const body = (
    <div className={`chat ${mode}`}>
      {mode === 'float' && (
        <div className="chat-head">
          <span>Sohbet</span>
          <button className="chat-close" onClick={() => setOpen(false)} aria-label="Sohbeti kapat">
            ×
          </button>
        </div>
      )}
      {mode === 'panel' && <h2>Sohbet</h2>}
      <div className="chat-list" ref={listRef}>
        {view.chat.length === 0 && <p className="hint">Henüz mesaj yok. İlk lafı sen at.</p>}
        {view.chat.map((m) => (
          <div key={m.id} className={`chat-msg ${m.playerId === view.me ? 'me' : ''}`}>
            <span className="cm-name">{m.name}</span>
            <span className="cm-text">{m.text}</span>
            <span className="cm-time">{time(m.at)}</span>
          </div>
        ))}
      </div>
      <form className="chat-form" onSubmit={send}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={300} placeholder="Bir şey yaz..." aria-label="Mesaj" />
        <button className="primary" disabled={!text.trim()}>
          Gönder
        </button>
      </form>
    </div>
  );

  if (mode === 'panel') return <section className="card-panel chat-panel">{body}</section>;

  return (
    <>
      {open ? (
        body
      ) : (
        <>
          {toast && (
            <button className="chat-toast" onClick={() => setOpen(true)}>
              <b>{toast.name}:</b> {toast.text}
            </button>
          )}
          <button className="chat-fab" onClick={() => setOpen(true)} aria-label="Sohbeti aç">
            💬{unread > 0 && <span className="chat-badge">{unread}</span>}
          </button>
        </>
      )}
    </>
  );
}
