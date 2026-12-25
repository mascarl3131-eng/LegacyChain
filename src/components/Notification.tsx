import { useStore } from '@/lib/store';

export default function Notification() {
  const { notif } = useStore();
  if (!notif) return null;
  const isError = ['#FF6B6B', '#E56B6F'].includes(notif.color.toUpperCase());
  return <div className="premium-notification" role={isError ? 'alert' : 'status'} data-error={isError}>{notif.msg}</div>;
}
