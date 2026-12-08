import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { toast } from 'react-toastify';
import api from '../../api/axios';
import {
  formatRupiah,
  formatTanggal,
  getPaymentStatusColor,
  getPaymentStatusLabel,
} from '../../utils/helpers';
import LoadingSpinner from '../../components/ui/LoadingSpinner';

export default function PaymentPage() {
  const { bookingId } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [confirming, setConfirming] = useState(false);

  const load = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const response = await api.get(`/payments/booking/${bookingId}`);
      setData(response.data);
    } catch (error) {
      if (!silent) {
        toast.error(error.response?.data?.message || 'Gagal memuat data pembayaran.');
      }
    } finally {
      if (!silent) setLoading(false);
    }
  }, [bookingId]);

  useEffect(() => { load(); }, [load]);

  const paymentStatus = data?.payment?.status;
  useEffect(() => {
    if (!data || ['Terverifikasi', 'Ditolak'].includes(paymentStatus)) return undefined;
    const timer = setInterval(() => load(true), 5000);
    return () => clearInterval(timer);
  }, [data, paymentStatus, load]);

  const copyAmount = async () => {
    try {
      await navigator.clipboard.writeText(String(data.payment.payable_amount));
      toast.success('Nominal berhasil disalin.');
    } catch {
      toast.error('Browser tidak mengizinkan penyalinan otomatis.');
    }
  };

  const downloadQr = () => {
    if (!data?.payment?.qr_data_url) return;
    const link = document.createElement('a');
    link.href = data.payment.qr_data_url;
    link.download = `qris-${data.payment.invoice}.png`;
    link.click();
  };

  const handleConfirm = async () => {
    setConfirming(true);
    try {
      await api.post(`/payments/booking/${bookingId}/confirm`);
      toast.success('Konfirmasi terkirim. Pembayaran akan diverifikasi admin.');
      await load(true);
    } catch (error) {
      toast.error(error.response?.data?.message || 'Gagal mengirim konfirmasi.');
    } finally {
      setConfirming(false);
    }
  };

  if (loading) return <LoadingSpinner fullPage text="Memuat pembayaran QRIS..." />;
  if (!data) {
    return (
      <div className="empty-state">
        <h3>Pembayaran Tidak Ditemukan</h3>
        <p>Data pembayaran untuk booking ini tidak tersedia.</p>
        <Link to="/riwayat" className="btn btn-secondary" style={{ marginTop: '16px' }}>Kembali ke Riwayat</Link>
      </div>
    );
  }

  const { booking, payment, merchant, qris_configured: qrisConfigured } = data;
  const isPaid = payment.status === 'Terverifikasi';
  const isRejected = payment.status === 'Ditolak';

  return (
    <div className="animate-fade payment-page">
      <div className="page-header">
        <h1>Pembayaran QRIS</h1>
        <p>Scan QRIS dinamis berikut menggunakan aplikasi e-wallet atau m-banking.</p>
      </div>

      <div className="payment-grid">
        <section className="card qr-card">
          <div className="qr-card-header">
            <div>
              <div className="booking-lapangan">{merchant.name || 'Merchant QRIS'}</div>
              <div className="booking-id">NMID: {merchant.nmid || payment.nmid || '—'}</div>
            </div>
            <span className={`badge ${getPaymentStatusColor(payment.status)}`}>
              {getPaymentStatusLabel(payment.status)}
            </span>
          </div>

          {qrisConfigured && payment.qr_data_url ? (
            <>
              <img className="qr-image" src={payment.qr_data_url} alt={`QRIS ${payment.invoice}`} />
              <div className="qr-hint">Nominal sudah terkunci di dalam QR. Jangan ubah nominal saat membayar.</div>
            </>
          ) : (
            <div className="empty-state" style={{ padding: '32px 12px' }}>
              <h3>QRIS Belum Aktif</h3>
              <p>Admin belum mengonfigurasi payload QRIS merchant. Silakan hubungi admin.</p>
            </div>
          )}

          <div className="qr-actions">
            <button className="btn btn-primary" onClick={downloadQr} disabled={!payment.qr_data_url}>
              Unduh Gambar QR
            </button>
            <Link to="/riwayat" className="btn btn-secondary">Kembali</Link>
          </div>
        </section>

        <section className="card payment-summary">
          <div className="card-header">
            <h3 className="card-title">Rincian Tagihan</h3>
            <span className="booking-id">{payment.invoice}</span>
          </div>

          <div className="payment-rows">
            <div className="payment-row">
              <span>Order ID</span>
              <strong>{payment.order_id}</strong>
            </div>
            <div className="payment-row">
              <span>Booking</span>
              <strong>#{booking.id} • {booking.lapangan?.nama || '—'}</strong>
            </div>
            <div className="payment-row">
              <span>Jadwal</span>
              <strong>{formatTanggal(booking.tanggal)} • {booking.jam_mulai}–{booking.jam_selesai}</strong>
            </div>
            <div className="payment-row">
              <span>Nominal dasar</span>
              <strong>{formatRupiah(payment.base_amount)}</strong>
            </div>
            <div className="payment-row">
              <span>Kode unik</span>
              <strong>+{payment.unique_code}</strong>
            </div>
            <div className="payment-row payment-total">
              <span>Total Tagihan Persis</span>
              <strong>{formatRupiah(payment.payable_amount)}</strong>
            </div>
          </div>

          <div className="copy-amount-row">
            <code>{payment.payable_amount}</code>
            <button className="btn btn-secondary btn-sm" onClick={copyAmount}>Salin Nominal</button>
          </div>

          {payment.expires_at && !isPaid && (
            <div className="payment-note">
              Bayar sebelum {new Date(payment.expires_at).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })} WIB.
            </div>
          )}

          {isPaid ? (
            <div className="payment-state payment-state-success">
              Pembayaran terverifikasi pada {payment.verified_at ? new Date(payment.verified_at).toLocaleString('id-ID') : '—'}.
            </div>
          ) : isRejected ? (
            <div className="payment-state payment-state-danger">
              Pembayaran ditolak{payment.rejection_reason ? `: ${payment.rejection_reason}` : '.'} Hubungi admin untuk invoice baru.
            </div>
          ) : payment.status === 'Menunggu Verifikasi' ? (
            <div className="payment-state payment-state-info">
              Konfirmasi sudah dikirim. Halaman ini akan otomatis berubah setelah pembayaran diverifikasi.
            </div>
          ) : (
            <>
              <div className="payment-state payment-state-warning">
                Transfer dengan nominal <strong>persis</strong> {formatRupiah(payment.payable_amount)} agar cocok otomatis.
              </div>
              <button className="btn btn-success btn-full" onClick={handleConfirm} disabled={confirming}>
                {confirming ? 'Mengirim...' : 'Saya Sudah Bayar'}
              </button>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
