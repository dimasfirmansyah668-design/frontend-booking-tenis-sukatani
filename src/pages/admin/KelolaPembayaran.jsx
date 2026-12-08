import { useCallback, useEffect, useState } from 'react';
import { toast } from 'react-toastify';
import api from '../../api/axios';
import { formatRupiah, getPaymentStatusColor, getPaymentStatusLabel } from '../../utils/helpers';
import LoadingSpinner from '../../components/ui/LoadingSpinner';
import Modal from '../../components/ui/Modal';

const EMPTY_FORM = {
  provider_mode: 'static-dynamic-webhook',
  static_qris_payload: '',
  merchant_name: '',
  merchant_nmid: '',
  webhook_secret: '',
};

const PAYMENT_FILTERS = ['semua', 'Menunggu Bayar', 'Menunggu Verifikasi', 'Terverifikasi', 'Ditolak'];

const EMPTY_TELEGRAM_FORM = {
  bot_token: '',
  admin_chat_id: '',
  webhook_secret: '',
  enabled: false,
  notify_on_new_invoice: true,
  notify_on_confirm: true,
  notify_on_verified: true,
  notify_on_unmatched: false,
};

export default function KelolaPembayaran() {
  const [tab, setTab] = useState('invoices');
  const [payments, setPayments] = useState([]);
  const [logs, setLogs] = useState([]);
  const [config, setConfig] = useState(null);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState('semua');
  const [configOpen, setConfigOpen] = useState(false);
  const [guideOpen, setGuideOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  const [processingId, setProcessingId] = useState(null);
  const [telegramConfig, setTelegramConfig] = useState(null);
  const [telegramForm, setTelegramForm] = useState(EMPTY_TELEGRAM_FORM);
  const [telegramInfo, setTelegramInfo] = useState(null);
  const [telegramBusy, setTelegramBusy] = useState('');

  const fetchAll = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams({ limit: '50' });
      if (filter !== 'semua') params.append('status', filter);
      const [paymentRes, logRes, configRes, telegramRes] = await Promise.all([
        api.get(`/payments?${params}`),
        api.get('/payments/logs?limit=40'),
        api.get('/payments/config'),
        api.get('/payments/telegram/config').catch(() => ({ data: { config: null } })),
      ]);
      setPayments(paymentRes.data.payments || []);
      setLogs(logRes.data.logs || []);
      setConfig(configRes.data.config);
      const tg = telegramRes.data.config || null;
      setTelegramConfig(tg);
      setTelegramForm({
        bot_token: '',
        admin_chat_id: tg?.admin_chat_id || '',
        webhook_secret: '',
        enabled: Boolean(tg?.enabled),
        notify_on_new_invoice: tg?.notify_on_new_invoice ?? true,
        notify_on_confirm: tg?.notify_on_confirm ?? true,
        notify_on_verified: tg?.notify_on_verified ?? true,
        notify_on_unmatched: tg?.notify_on_unmatched ?? false,
      });
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal memuat data pembayaran.');
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => { fetchAll(); }, [fetchAll]);

  const openConfig = () => {
    setForm({
      provider_mode: config?.provider_mode || EMPTY_FORM.provider_mode,
      static_qris_payload: config?.static_qris_payload || '',
      merchant_name: config?.merchant_name || '',
      merchant_nmid: config?.merchant_nmid || '',
      webhook_secret: '',
    });
    setConfigOpen(true);
  };

  const saveConfig = async () => {
    setSaving(true);
    try {
      const payload = {
        provider_mode: form.provider_mode,
        static_qris_payload: form.static_qris_payload,
        merchant_name: form.merchant_name,
        merchant_nmid: form.merchant_nmid,
      };
      if (form.webhook_secret.trim()) payload.webhook_secret = form.webhook_secret.trim();

      const { data } = await api.put('/payments/config', payload);
      setConfig(data.config);
      setConfigOpen(false);
      toast.success('Konfigurasi QRIS disimpan. Invoice belum lunas diregenerasi.');
      fetchAll();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal menyimpan konfigurasi.');
    } finally {
      setSaving(false);
    }
  };

  const verifyPayment = async (payment) => {
    if (!window.confirm(`Verifikasi pembayaran ${payment.invoice} sebesar ${formatRupiah(payment.payable_amount)}?`)) return;
    setProcessingId(payment.id);
    try {
      await api.patch(`/payments/${payment.id}/verify`);
      toast.success('Pembayaran berhasil diverifikasi.');
      fetchAll();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal memverifikasi pembayaran.');
    } finally {
      setProcessingId(null);
    }
  };

  const rejectPayment = async (payment) => {
    const reason = window.prompt('Alasan penolakan pembayaran (opsional):', '');
    if (reason === null) return;
    setProcessingId(payment.id);
    try {
      await api.patch(`/payments/${payment.id}/reject`, { reason });
      toast.success('Pembayaran ditolak.');
      fetchAll();
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal menolak pembayaran.');
    } finally {
      setProcessingId(null);
    }
  };

  const copyText = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} disalin.`);
    } catch {
      toast.error('Browser tidak mengizinkan penyalinan otomatis.');
    }
  };

  const saveTelegram = async () => {
    setTelegramBusy('save');
    try {
      const payload = {
        admin_chat_id: telegramForm.admin_chat_id,
        enabled: telegramForm.enabled,
        notify_on_new_invoice: telegramForm.notify_on_new_invoice,
        notify_on_confirm: telegramForm.notify_on_confirm,
        notify_on_verified: telegramForm.notify_on_verified,
        notify_on_unmatched: telegramForm.notify_on_unmatched,
      };
      if (telegramForm.bot_token.trim()) payload.bot_token = telegramForm.bot_token.trim();
      if (telegramForm.webhook_secret.trim()) payload.webhook_secret = telegramForm.webhook_secret.trim();

      const { data } = await api.put('/payments/telegram/config', payload);
      setTelegramConfig(data.config);
      setTelegramForm((prev) => ({ ...prev, bot_token: '', webhook_secret: '' }));
      toast.success('Konfigurasi Telegram disimpan.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal menyimpan konfigurasi Telegram.');
    } finally {
      setTelegramBusy('');
    }
  };

  const testTelegram = async () => {
    setTelegramBusy('test');
    try {
      const { data } = await api.post('/payments/telegram/test');
      toast.success(data.message || 'Pesan tes dikirim.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal mengirim pesan tes.');
    } finally {
      setTelegramBusy('');
    }
  };

  const setTelegramWebhook = async () => {
    setTelegramBusy('webhook');
    try {
      const { data } = await api.post('/payments/telegram/set-webhook');
      toast.success(data.message || 'Webhook Telegram dipasang.');
      setTelegramInfo(data.result || null);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal memasang webhook Telegram.');
    } finally {
      setTelegramBusy('');
    }
  };

  const checkTelegramWebhook = async () => {
    setTelegramBusy('info');
    try {
      const { data } = await api.get('/payments/telegram/webhook-info');
      setTelegramInfo(data.result || null);
      if (data.result?.ok) toast.info('Info webhook diperbarui.');
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal mengambil info webhook.');
    } finally {
      setTelegramBusy('');
    }
  };

  const guideBodyTemplate = 'sourceApp=DANA Bisnis&title=[not_title]&body=[notification]';

  return (
    <div className="animate-fade">
      <div className="page-header" style={{ display: 'flex', justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap' }}>
        <div>
          <h1>Pembayaran QRIS</h1>
          <p>Invoice dinamis, verifikasi webhook Android, dan riwayat notifikasi.</p>
        </div>
        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
          <button className="btn btn-secondary" onClick={() => setGuideOpen(true)}>Panduan MacroDroid</button>
          <button className="btn btn-primary" onClick={openConfig}>Konfigurasi QRIS</button>
        </div>
      </div>

      {config && !config.qris_configured && (
        <div className="payment-state payment-state-warning" style={{ marginBottom: '20px' }}>
          Payload QRIS statis belum diatur. Pelanggan belum bisa membayar sampai konfigurasi disimpan.
        </div>
      )}

      <div className="tabs">
        <button className={`tab-btn ${tab === 'invoices' ? 'active' : ''}`} onClick={() => setTab('invoices')}>
          Invoice ({payments.length})
        </button>
        <button className={`tab-btn ${tab === 'logs' ? 'active' : ''}`} onClick={() => setTab('logs')}>
          Log Webhook ({logs.length})
        </button>
        <button className={`tab-btn ${tab === 'telegram' ? 'active' : ''}`} onClick={() => setTab('telegram')}>
          Telegram Bot
        </button>
      </div>

      {tab === 'invoices' && (
        <>
          <div className="filters-bar">
            <select className="form-select filter-select" value={filter} onChange={(event) => setFilter(event.target.value)}>
              {PAYMENT_FILTERS.map((status) => (
                <option key={status} value={status}>{status === 'semua' ? 'Semua Status' : getPaymentStatusLabel(status)}</option>
              ))}
            </select>
            <button className="btn btn-ghost btn-sm" onClick={fetchAll}>Muat Ulang</button>
            <span style={{ color: 'var(--text-muted)', fontSize: '0.875rem', marginLeft: 'auto' }}>
              {payments.length} invoice
            </span>
          </div>

          {loading ? (
            <LoadingSpinner text="Memuat invoice..." />
          ) : payments.length === 0 ? (
            <div className="empty-state"><h3>Tidak Ada Invoice</h3><p>Invoice muncul setelah pelanggan melakukan booking.</p></div>
          ) : (
            <div className="table-wrapper">
              <table className="table">
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Pelanggan</th>
                    <th>Total</th>
                    <th>Status</th>
                    <th>Verifikasi</th>
                    <th>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {payments.map((payment) => (
                    <tr key={payment.id}>
                      <td>
                        <div style={{ fontWeight: 600, fontSize: '0.82rem' }}>{payment.invoice}</div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{payment.order_id}</div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 600, fontSize: '0.85rem' }}>{payment.booking?.user?.nama || '—'}</div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{payment.booking?.lapangan?.nama || '—'}</div>
                      </td>
                      <td>
                        <div style={{ fontWeight: 700, fontSize: '0.85rem', color: 'var(--color-primary)' }}>{formatRupiah(payment.payable_amount)}</div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>Dasar {formatRupiah(payment.base_amount)} + {payment.unique_code}</div>
                      </td>
                      <td>
                        <span className={`badge ${getPaymentStatusColor(payment.status)}`} style={{ fontSize: '0.7rem' }}>
                          {getPaymentStatusLabel(payment.status)}
                        </span>
                      </td>
                      <td style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                        {payment.verified_at ? new Date(payment.verified_at).toLocaleString('id-ID') : '—'}
                      </td>
                      <td>
                        <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                          {payment.status !== 'Terverifikasi' && payment.status !== 'Ditolak' && (
                            <>
                              <button className="btn btn-success btn-sm" disabled={processingId === payment.id} onClick={() => verifyPayment(payment)}>
                                Verifikasi
                              </button>
                              <button className="btn btn-danger btn-sm" disabled={processingId === payment.id} onClick={() => rejectPayment(payment)}>
                                Tolak
                              </button>
                            </>
                          )}
                          {payment.status === 'Terverifikasi' && (
                            <span style={{ fontSize: '0.75rem', color: 'var(--color-success)', fontWeight: 600 }}>Terkunci</span>
                          )}
                          {payment.status === 'Ditolak' && (
                            <span style={{ fontSize: '0.75rem', color: 'var(--color-danger)' }}>Ditolak</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {tab === 'logs' && (
        <>
          <div className="filters-bar">
            <button className="btn btn-ghost btn-sm" onClick={fetchAll}>Muat Ulang</button>
            <span style={{ color: 'var(--text-muted)', fontSize: '0.875rem', marginLeft: 'auto' }}>{logs.length} log terbaru</span>
          </div>

          {loading ? (
            <LoadingSpinner text="Memuat log webhook..." />
          ) : logs.length === 0 ? (
            <div className="empty-state"><h3>Belum Ada Log</h3><p>Log muncul saat MacroDroid mengirim notifikasi ke endpoint webhook.</p></div>
          ) : (
            <div className="table-wrapper">
              <table className="table">
                <thead>
                  <tr>
                    <th>Waktu</th>
                    <th>Status</th>
                    <th>Source</th>
                    <th>Nominal</th>
                    <th>Invoice</th>
                    <th>Notifikasi</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((log) => (
                    <tr key={log.id}>
                      <td style={{ fontSize: '0.75rem' }}>{new Date(log.received_at).toLocaleString('id-ID')}</td>
                      <td>
                        <span className={`badge ${log.status === 'MATCHED' ? 'badge-success' : log.status === 'REJECTED' ? 'badge-danger' : 'badge-warning'}`}>
                          {log.status}
                        </span>
                      </td>
                      <td style={{ fontSize: '0.8rem' }}>{log.source_app || '—'}</td>
                      <td style={{ fontSize: '0.8rem' }}>{log.extracted_amount ? formatRupiah(log.extracted_amount) : '—'}</td>
                      <td style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>{log.matched_order_id || '—'}</td>
                      <td style={{ maxWidth: '320px' }}>
                        <div style={{ fontSize: '0.78rem', fontWeight: 600 }}>{log.raw_title || '—'}</div>
                        <details>
                          <summary style={{ cursor: 'pointer', fontSize: '0.72rem', color: 'var(--text-muted)' }}>Lihat teks mentah</summary>
                          <pre className="webhook-raw">{log.raw_body || '(kosong)'}</pre>
                        </details>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}

      {tab === 'telegram' && (
        <div className="telegram-panel">
          {telegramConfig && !telegramConfig.configured && (
            <div className="payment-state payment-state-warning">
              Bot Telegram belum lengkap. Isi bot token dan minimal satu chat ID, lalu aktifkan.
            </div>
          )}

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">Konfigurasi Bot Telegram</h3>
              <span className={`badge ${telegramConfig?.enabled && telegramConfig?.configured ? 'badge-success' : 'badge-warning'}`}>
                {telegramConfig?.enabled && telegramConfig?.configured ? 'Aktif' : 'Belum aktif'}
              </span>
            </div>

            <div className="form-group">
              <label className="form-label">Bot Token</label>
              <input
                className="form-input"
                type="password"
                placeholder={telegramConfig?.bot_token_set ? `Tersimpan (${telegramConfig.bot_token_masked}) — kosongkan bila tidak diubah` : '123456789:AA...'}
                value={telegramForm.bot_token}
                onChange={(event) => setTelegramForm({ ...telegramForm, bot_token: event.target.value })}
              />
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Buat bot lewat @BotFather lalu tempel token di sini. Token disimpan dan hanya ditampilkan tersamar.</span>
            </div>

            <div className="form-row">
              <div className="form-group">
                <label className="form-label">Chat ID Admin</label>
                <input
                  className="form-input"
                  placeholder="123456789, -1001234567890"
                  value={telegramForm.admin_chat_id}
                  onChange={(event) => setTelegramForm({ ...telegramForm, admin_chat_id: event.target.value })}
                />
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Boleh beberapa ID, pisahkan koma. Kirim /start ke bot untuk melihat chat ID Anda.</span>
              </div>
              <div className="form-group">
                <label className="form-label">Webhook Secret</label>
                <input
                  className="form-input"
                  type="password"
                  placeholder={telegramConfig?.webhook_secret_set ? `Tersimpan (${telegramConfig.webhook_secret_masked})` : 'Minimal 16 karakter'}
                  value={telegramForm.webhook_secret}
                  onChange={(event) => setTelegramForm({ ...telegramForm, webhook_secret: event.target.value })}
                />
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Dipakai sebagai <code>X-Telegram-Bot-Api-Secret-Token</code>.</span>
              </div>
            </div>

            <div className="tg-toggles">
              <label className="checkbox-row">
                <input type="checkbox" checked={telegramForm.enabled} onChange={(event) => setTelegramForm({ ...telegramForm, enabled: event.target.checked })} />
                Aktifkan notifikasi &amp; approval Telegram
              </label>
              <label className="checkbox-row">
                <input type="checkbox" checked={telegramForm.notify_on_new_invoice} onChange={(event) => setTelegramForm({ ...telegramForm, notify_on_new_invoice: event.target.checked })} />
                Notifikasi invoice baru
              </label>
              <label className="checkbox-row">
                <input type="checkbox" checked={telegramForm.notify_on_confirm} onChange={(event) => setTelegramForm({ ...telegramForm, notify_on_confirm: event.target.checked })} />
                Notifikasi &quot;Saya Sudah Bayar&quot;
              </label>
              <label className="checkbox-row">
                <input type="checkbox" checked={telegramForm.notify_on_verified} onChange={(event) => setTelegramForm({ ...telegramForm, notify_on_verified: event.target.checked })} />
                Notifikasi pembayaran terverifikasi
              </label>
              <label className="checkbox-row">
                <input type="checkbox" checked={telegramForm.notify_on_unmatched} onChange={(event) => setTelegramForm({ ...telegramForm, notify_on_unmatched: event.target.checked })} />
                Notifikasi dana masuk tidak cocok
              </label>
            </div>

            <div className="tg-actions">
              <button className="btn btn-primary" onClick={saveTelegram} disabled={telegramBusy === 'save'}>
                {telegramBusy === 'save' ? 'Menyimpan...' : 'Simpan Konfigurasi'}
              </button>
              <button className="btn btn-secondary" onClick={testTelegram} disabled={telegramBusy === 'test'}>
                {telegramBusy === 'test' ? 'Mengirim...' : 'Kirim Pesan Tes'}
              </button>
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">Webhook Telegram</h3>
            </div>
            <div className="config-webhook-box">
              <div className="form-label">URL Webhook</div>
              <code className="config-code">{telegramConfig?.webhook_url || '—'}</code>
              <div style={{ display: 'flex', gap: '8px', marginTop: '8px', flexWrap: 'wrap' }}>
                <button className="btn btn-ghost btn-sm" onClick={() => copyText(telegramConfig?.webhook_url || '', 'URL webhook')}>Salin URL</button>
                <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', alignSelf: 'center' }}>
                  Header: <code>{telegramConfig?.webhook_header_name || 'X-Telegram-Bot-Api-Secret-Token'}</code>
                </span>
              </div>
            </div>

            <div className="tg-actions">
              <button className="btn btn-primary" onClick={setTelegramWebhook} disabled={telegramBusy === 'webhook'}>
                {telegramBusy === 'webhook' ? 'Memasang...' : 'Pasang Webhook'}
              </button>
              <button className="btn btn-secondary" onClick={checkTelegramWebhook} disabled={telegramBusy === 'info'}>
                {telegramBusy === 'info' ? 'Memuat...' : 'Cek Info Webhook'}
              </button>
            </div>

            {telegramInfo && (
              <pre className="webhook-raw">{JSON.stringify(telegramInfo, null, 2)}</pre>
            )}

            <div className="payment-state payment-state-info">
              Telegram hanya menerima URL <strong>HTTPS publik</strong>. Saat develop di laptop, gunakan ngrok/Cloudflare Tunnel dan set <code>PUBLIC_API_URL</code> ke URL HTTPS tersebut.
            </div>
          </div>

          <div className="card">
            <div className="card-header">
              <h3 className="card-title">Approval dari Telegram</h3>
            </div>
            <ol className="guide-list">
              <li><strong>Notifikasi otomatis:</strong> setiap invoice baru, konfirmasi &quot;Saya Sudah Bayar&quot;, dan pembayaran terverifikasi dikirim ke chat admin.</li>
              <li><strong>Tombol Verifikasi / Tolak:</strong> muncul langsung di pesan notifikasi. Tekan tombol untuk memproses tanpa membuka panel web.</li>
              <li><strong>Fallback MacroDroid gagal:</strong> kirim/forward teks notifikasi dana masuk (contoh <code>Rp150.001 diterima DANA Bisnis</code>) ke bot. Bot mencocokkan nominal dengan invoice aktif dan menampilkan tombol approval.</li>
              <li><strong>Perintah manual:</strong> <code>/pending</code>, <code>/status</code>, <code>/verify INV-000123</code>, <code>/reject INV-000123 alasan</code>.</li>
              <li><strong>Keamanan:</strong> hanya chat ID terdaftar yang boleh approve/tolak; webhook divalidasi dengan secret header.</li>
            </ol>
          </div>
        </div>
      )}

      <Modal
        isOpen={configOpen}
        onClose={() => setConfigOpen(false)}
        title="Konfigurasi QRIS & Webhook"
        size="lg"
        footer={
          <>
            <button className="btn btn-secondary" onClick={() => setConfigOpen(false)} disabled={saving}>Batal</button>
            <button className="btn btn-primary" onClick={saveConfig} disabled={saving}>
              {saving ? 'Menyimpan...' : 'Simpan & Regenerasi Invoice'}
            </button>
          </>
        }
      >
        <div className="form-group">
          <label className="form-label">Provider</label>
          <select className="form-select" value={form.provider_mode} onChange={(event) => setForm({ ...form, provider_mode: event.target.value })}>
            <option value="static-dynamic-webhook">Static → Dynamic + Webhook (aktif)</option>
            <option value="midtrans" disabled>Midtrans (belum tersedia)</option>
            <option value="xendit" disabled>Xendit (belum tersedia)</option>
            <option value="tripay" disabled>Tripay (belum tersedia)</option>
          </select>
        </div>

        <div className="form-group">
          <label className="form-label">Payload QRIS Statis Merchant <span>*</span></label>
          <textarea
            className="form-textarea"
            style={{ minHeight: '120px', fontFamily: 'monospace', fontSize: '0.8rem' }}
            placeholder="00020101021126..."
            value={form.static_qris_payload}
            onChange={(event) => setForm({ ...form, static_qris_payload: event.target.value })}
          />
          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>CRC divalidasi sebelum disimpan. Nama merchant & NMID diambil otomatis bila kosong.</span>
        </div>

        <div className="form-row">
          <div className="form-group">
            <label className="form-label">Nama Merchant</label>
            <input className="form-input" value={form.merchant_name} onChange={(event) => setForm({ ...form, merchant_name: event.target.value })} />
          </div>
          <div className="form-group">
            <label className="form-label">NMID</label>
            <input className="form-input" value={form.merchant_nmid} onChange={(event) => setForm({ ...form, merchant_nmid: event.target.value })} />
          </div>
        </div>

        <div className="form-group">
          <label className="form-label">Webhook Secret Baru</label>
          <input
            className="form-input"
            type="password"
            placeholder={config?.webhook_secret_set ? `Tersimpan (${config.webhook_secret_masked}) — kosongkan bila tidak diubah` : 'Minimal 16 karakter'}
            value={form.webhook_secret}
            onChange={(event) => setForm({ ...form, webhook_secret: event.target.value })}
          />
        </div>

        <div className="config-webhook-box">
          <div className="form-label">URL Webhook Aktif</div>
          <code className="config-code">{config?.webhook_url || '—'}</code>
          <div style={{ display: 'flex', gap: '8px', marginTop: '8px' }}>
            <button className="btn btn-ghost btn-sm" onClick={() => copyText(config?.webhook_url || '', 'URL webhook')}>Salin URL</button>
            <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', alignSelf: 'center' }}>Header: x-webhook-secret</span>
          </div>
        </div>
      </Modal>

      <Modal
        isOpen={guideOpen}
        onClose={() => setGuideOpen(false)}
        title="Panduan Setup MacroDroid"
        size="lg"
        footer={<button className="btn btn-secondary" onClick={() => setGuideOpen(false)}>Tutup</button>}
      >
        <ol className="guide-list">
          <li><strong>Trigger:</strong> Notifikasi Diterima → pilih aplikasi merchant (DANA/GoPay Merchant/BCA/BRI) → Konten apapun.</li>
          <li><strong>Action:</strong> Permintaan HTTP (POST) ke URL webhook publik (HTTPS, tanpa login/deployment protection).</li>
          <li><strong>Header:</strong> <code>x-webhook-secret</code> = secret yang disimpan di konfigurasi.</li>
          <li><strong>Content-Type:</strong> <code>application/x-www-form-urlencoded</code> (disarankan).</li>
          <li><strong>Body:</strong> gunakan template di bawah ini.</li>
        </ol>

        <div className="config-webhook-box">
          <div className="form-label">URL Webhook</div>
          <code className="config-code">{config?.webhook_url || '—'}</code>
          <button className="btn btn-ghost btn-sm" style={{ marginTop: '8px' }} onClick={() => copyText(config?.webhook_url || '', 'URL webhook')}>Salin URL</button>
        </div>

        <div className="config-webhook-box">
          <div className="form-label">Template Body</div>
          <pre className="webhook-raw">{guideBodyTemplate}</pre>
          <button className="btn btn-ghost btn-sm" onClick={() => copyText(guideBodyTemplate, 'Template body')}>Salin Template</button>
        </div>

        <div className="payment-state payment-state-warning">
          Xiaomi/MIUI/HyperOS: aktifkan Akses Notifikasi, Autostart, Penghemat Baterai = Tidak ada pembatasan, kunci MacroDroid di Recent Apps, dan pastikan sakelar makro + sakelar utama aktif.
        </div>
      </Modal>
    </div>
  );
}
