import { FormEvent, useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { api, WorkspaceApplication } from './api';

const typeLabel = (type: WorkspaceApplication['type']) => type === 'SELLER' ? 'Đăng ký bán hàng' : 'Đăng ký làm KOL';
const statusLabel: Record<WorkspaceApplication['status'], string> = {
  DRAFT: 'Bản nháp',
  PENDING: 'Chờ duyệt',
  NEEDS_CHANGES: 'Cần bổ sung',
  APPROVED: 'Đã chấp thuận',
  REJECTED: 'Đã từ chối',
  WITHDRAWN: 'Đã rút'
};

export function MyApplicationsPage() {
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const [type, setType] = useState<'SELLER' | 'KOL'>(searchParams.get('type') === 'KOL' ? 'KOL' : 'SELLER');
  useEffect(() => {
    setType(searchParams.get('type') === 'KOL' ? 'KOL' : 'SELLER');
  }, [searchParams]);
  const applications = useQuery({ queryKey: ['my-applications'], queryFn: api.myApplications });
  const submit = useMutation({
    mutationFn: (data: Parameters<typeof api.submitApplication>[0]) => api.submitApplication(data),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['my-applications'] })
  });
  const withdraw = useMutation({
    mutationFn: api.withdrawApplication,
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['my-applications'] })
  });

  const submitForm = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    if (type === 'SELLER') {
      submit.mutate({
        type,
        shopName: String(data.get('shopName') ?? '').trim(),
        contactPhone: String(data.get('contactPhone') ?? '').trim()
      });
    } else {
      submit.mutate({
        type,
        introduction: String(data.get('introduction') ?? '').trim(),
        channelUrl: String(data.get('channelUrl') ?? '').trim()
      });
    }
  };

  return (
    <section className="page-section">
      <div className="eyebrow">ĐĂNG KÝ ĐỐI TÁC</div>
      <h1 className="page-title">Yêu cầu của tôi</h1>
      <p className="dashboard-intro">Gửi hồ sơ bán hàng hoặc KOL và theo dõi phản hồi từ quản trị viên.</p>
      <section className="settings-card">
        <h2>Tạo yêu cầu</h2>
        <div className="form-tabs">
          <button type="button" className={`button ${type === 'SELLER' ? 'button-primary' : 'button-quiet'}`} onClick={() => setType('SELLER')}>Đăng ký bán hàng</button>
          <button type="button" className={`button ${type === 'KOL' ? 'button-primary' : 'button-quiet'}`} onClick={() => setType('KOL')}>Đăng ký làm KOL</button>
        </div>
        <form className="seller-form" onSubmit={submitForm}>
          {type === 'SELLER' ? (
            <div className="seller-form-grid">
              <label>Tên cửa hàng<input name="shopName" minLength={2} maxLength={160} required /></label>
              <label>Số điện thoại liên hệ<input name="contactPhone" inputMode="tel" minLength={8} maxLength={20} required /></label>
            </div>
          ) : (
            <>
              <label>Giới thiệu về bạn<textarea name="introduction" rows={4} minLength={10} maxLength={2000} required /></label>
              <label>Liên kết kênh của bạn<input name="channelUrl" type="url" maxLength={500} placeholder="https://..." required /></label>
            </>
          )}
          {submit.error && <div className="notice error">{submit.error.message}</div>}
          {submit.isSuccess && <div className="notice success">Đã gửi yêu cầu, bạn có thể theo dõi trạng thái bên dưới.</div>}
          <button className="button button-primary" disabled={submit.isPending}>
            {submit.isPending ? 'Đang gửi...' : 'Gửi yêu cầu'}
          </button>
        </form>
      </section>

      <section className="catalog-section">
        <h2>Lịch sử yêu cầu</h2>
        {applications.isPending && <div className="state-card">Đang tải yêu cầu...</div>}
        {applications.isError && <div className="notice error">{applications.error.message}</div>}
        {applications.data?.length === 0 && <div className="state-card">Bạn chưa gửi yêu cầu nào.</div>}
        {applications.data?.map((application) => (
          <article className="notification-item" key={application.id}>
            <div className="notification-copy">
              <div className="notification-heading">
                <strong>{typeLabel(application.type)}</strong>
                <span>{statusLabel[application.status]}</span>
              </div>
              <p>{application.type === 'SELLER'
                ? `${application.payload.shopName ?? ''} · ${application.payload.contactPhone ?? ''}`
                : `${application.payload.channelUrl ?? ''} · ${application.payload.introduction ?? ''}`}</p>
              {application.reviewNote && <p className="notice warning">Phản hồi: {application.reviewNote}</p>}
              <time>Gửi lúc {new Date(application.submittedAt).toLocaleString('vi-VN')}</time>
            </div>
            {['PENDING', 'DRAFT'].includes(application.status) && (
              <button
                type="button"
                className="button button-quiet"
                disabled={withdraw.isPending}
                onClick={() => {
                  if (window.confirm(`Rút yêu cầu "${typeLabel(application.type)}"?`)) withdraw.mutate(application.id);
                }}
              >
                Rút yêu cầu
              </button>
            )}
          </article>
        ))}
        {withdraw.error && <div className="notice error">{withdraw.error.message}</div>}
      </section>
    </section>
  );
}

export function AdminApplicationsPage() {
  const queryClient = useQueryClient();
  const [type, setType] = useState('');
  const [status, setStatus] = useState('PENDING');
  const [notes, setNotes] = useState<Record<string, string>>({});
  const applications = useQuery({
    queryKey: ['admin-applications', type, status],
    queryFn: () => api.adminApplications(type || undefined, status || undefined)
  });
  const decide = useMutation({
    mutationFn: ({ id, nextStatus, note }: { id: string; nextStatus: 'APPROVED' | 'REJECTED' | 'NEEDS_CHANGES'; note?: string }) =>
      api.decideApplication(id, nextStatus, note),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ['admin-applications'] });
      void queryClient.invalidateQueries({ queryKey: ['admin-dashboard'] });
    }
  });

  return (
    <section className="page-section">
      <div className="eyebrow">QUẢN TRỊ ĐỐI TÁC</div>
      <h1 className="page-title">Duyệt yêu cầu bán hàng và KOL</h1>
      <div className="seller-form-grid application-filters">
        <label>Loại yêu cầu
          <select value={type} onChange={(event) => setType(event.target.value)}>
            <option value="">Tất cả</option><option value="SELLER">Bán hàng</option><option value="KOL">KOL</option>
          </select>
        </label>
        <label>Trạng thái
          <select value={status} onChange={(event) => setStatus(event.target.value)}>
            <option value="">Tất cả</option>
            <option value="PENDING">Chờ duyệt</option><option value="NEEDS_CHANGES">Cần bổ sung</option>
            <option value="APPROVED">Đã chấp thuận</option><option value="REJECTED">Đã từ chối</option>
            <option value="WITHDRAWN">Đã rút</option>
          </select>
        </label>
      </div>
      {applications.isPending && <div className="state-card">Đang tải yêu cầu...</div>}
      {applications.isError && <div className="notice error">{applications.error.message}</div>}
      {applications.data?.length === 0 && <div className="state-card">Không có yêu cầu phù hợp.</div>}
      {applications.data?.map((application) => (
        <ApplicationReviewCard
          key={application.id}
          application={application}
          note={notes[application.id] ?? ''}
          onNoteChange={(note) => setNotes((current) => ({ ...current, [application.id]: note }))}
          onDecision={(nextStatus) => decide.mutate({ id: application.id, nextStatus, note: notes[application.id] })}
          busy={decide.isPending && decide.variables?.id === application.id}
        />
      ))}
      {decide.error && <div className="notice error">{decide.error.message}</div>}
    </section>
  );
}

function ApplicationReviewCard({
  application,
  note,
  onNoteChange,
  onDecision,
  busy
}: {
  application: WorkspaceApplication;
  note: string;
  onNoteChange: (note: string) => void;
  onDecision: (status: 'APPROVED' | 'REJECTED' | 'NEEDS_CHANGES') => void;
  busy: boolean;
}) {
  const canDecide = application.status === 'PENDING' || application.status === 'NEEDS_CHANGES';
  return (
    <article className="notification-item">
      <div className="notification-copy">
        <div className="notification-heading">
          <strong>{typeLabel(application.type)} · {application.user?.fullName}</strong>
          <span>{statusLabel[application.status]}</span>
        </div>
        <p>{application.user?.email}</p>
        {Object.entries(application.payload).filter(([, value]) => value).map(([key, value]) => (
          <p key={key}><strong>{key}:</strong> {value}</p>
        ))}
        {application.reviewNote && <p>Phản hồi trước: {application.reviewNote}</p>}
        <time>Gửi lúc {new Date(application.submittedAt).toLocaleString('vi-VN')}</time>
      </div>
      {canDecide && (
        <div className="application-review-actions">
          <label>Ghi chú hoặc lý do<input value={note} onChange={(event) => onNoteChange(event.target.value)} maxLength={1000} /></label>
          <button className="button button-primary" disabled={busy} onClick={() => onDecision('APPROVED')}>Chấp thuận</button>
          <button className="button button-quiet" disabled={busy || !note.trim()} onClick={() => onDecision('NEEDS_CHANGES')}>Yêu cầu bổ sung</button>
          <button className="button button-quiet" disabled={busy || !note.trim()} onClick={() => onDecision('REJECTED')}>Từ chối</button>
        </div>
      )}
    </article>
  );
}
