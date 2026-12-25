import { useEffect, useState, type ReactNode } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { IconRefresh, IconTrash } from '@tabler/icons-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import {
  deleteRenderBotCheck,
  fetchRenderBotCheck,
  renderBotErrorToast,
  updateRenderBotCheck,
} from '@/lib/renderbotAnalytics';
import { cn } from '@/lib/utils';
import { CachedBadge, ConfirmDialog, DataViewer, ErrorPanel, StatusBadge } from './shared';
import { formatDateTime, formatDuration, useInvalidateRenderBot } from './utils';

const MetaItem = ({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) => (
  <div className="min-w-0 space-y-0.5">
    <dt className="text-xs text-muted-foreground">{label}</dt>
    <dd className="break-words text-sm">{children}</dd>
  </div>
);

export const CheckDetailDialog = ({
  checkId,
  onClose,
}: {
  checkId: number | null;
  onClose: () => void;
}) => {
  const invalidate = useInvalidateRenderBot();
  const [note, setNote] = useState('');
  const [confirmDelete, setConfirmDelete] = useState(false);

  const query = useQuery({
    queryKey: ['renderbot', 'check', checkId],
    queryFn: ({ signal }) => fetchRenderBotCheck(checkId as number, signal),
    enabled: checkId !== null,
    retry: false,
  });

  useEffect(() => {
    if (query.data) setNote(query.data.note ?? '');
  }, [query.data]);

  useEffect(() => {
    if (checkId === null) {
      setNote('');
      setConfirmDelete(false);
    }
  }, [checkId]);

  const saveNote = useMutation({
    mutationFn: () => updateRenderBotCheck(checkId as number, { note: note.trim() ? note : null }),
    onSuccess: () => {
      toast.success('Note saved');
      invalidate();
    },
    onError: (error) => toast.error(renderBotErrorToast(error)),
  });

  const deleteCheck = useMutation({
    mutationFn: () => deleteRenderBotCheck(checkId as number),
    onSuccess: () => {
      toast.success('Check deleted');
      setConfirmDelete(false);
      onClose();
      invalidate();
    },
    onError: (error) => toast.error(renderBotErrorToast(error)),
  });

  const detail = query.data;
  const userLabel = detail
    ? detail.user.display_name ?? detail.user.username ?? detail.user.id
    : '';

  return (
    <>
      <Dialog
        open={checkId !== null}
        onOpenChange={(open) => {
          if (!open) onClose();
        }}
      >
        <DialogContent className="max-h-[88vh] max-w-3xl overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              Check {checkId !== null ? `#${checkId}` : ''}
            </DialogTitle>
            <DialogDescription>
              {detail
                ? `${formatDateTime(detail.created_at)} by ${userLabel}`
                : 'Full stored check row and answer.'}
            </DialogDescription>
          </DialogHeader>

          {query.isPending ? (
            <div className="space-y-3">
              <Skeleton className="h-24 w-full" />
              <Skeleton className="h-40 w-full" />
            </div>
          ) : query.isError ? (
            <ErrorPanel error={query.error} onRetry={() => query.refetch()} title="Could not load check" />
          ) : detail ? (
            <div className="space-y-5">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={detail.status} />
                <CachedBadge cached={detail.from_cache} />
                <Badge variant="secondary" className="font-mono text-[11px]">
                  {detail.command}
                </Badge>
                {detail.source ? (
                  <Badge variant="outline" className="font-mono text-[11px]">
                    {detail.source}
                  </Badge>
                ) : null}
                <Button
                  variant="ghost"
                  size="icon"
                  className="ml-auto h-7 w-7"
                  onClick={() => query.refetch()}
                  aria-label="Refresh check"
                >
                  <IconRefresh className={cn('h-4 w-4', query.isFetching && 'animate-spin')} />
                </Button>
              </div>

              <dl className="grid gap-4 border border-border/60 bg-muted/20 p-4 sm:grid-cols-2 lg:grid-cols-3">
                <MetaItem label="Created">{formatDateTime(detail.created_at)}</MetaItem>
                <MetaItem label="User">
                  {userLabel}
                  <span className="block font-mono text-[11px] text-muted-foreground">
                    {detail.user.username ? `@${detail.user.username} ` : ''}
                    {detail.user.id}
                  </span>
                </MetaItem>
                <MetaItem label="Server">
                  {detail.guild ? (
                    <>
                      {detail.guild.name ?? detail.guild.id}
                      <span className="block font-mono text-[11px] text-muted-foreground">
                        {detail.guild.id}
                      </span>
                    </>
                  ) : (
                    'Direct message'
                  )}
                </MetaItem>
                <MetaItem label="Channel">
                  <span className="font-mono text-xs">{detail.channel_id ?? '-'}</span>
                </MetaItem>
                <MetaItem label="Command">
                  <span className="font-mono text-xs">{detail.command}</span>
                </MetaItem>
                <MetaItem label="Source">
                  <span className="font-mono text-xs">{detail.source ?? '-'}</span>
                </MetaItem>
                <MetaItem label="Duration">{formatDuration(detail.duration_ms)}</MetaItem>
                <MetaItem label="Cache">
                  {detail.from_cache === null ? '-' : detail.from_cache ? 'Served from cache' : 'Fresh lookup'}
                </MetaItem>
                <MetaItem label="Check id">
                  <span className="font-mono text-xs">{detail.id}</span>
                </MetaItem>
                <div className="sm:col-span-2 lg:col-span-3">
                  <MetaItem label="Request">
                    <span className="font-mono text-xs whitespace-pre-wrap break-words">
                      {detail.request ?? '-'}
                    </span>
                  </MetaItem>
                </div>
              </dl>

              {detail.error ? (
                <div className="border border-destructive/40 bg-destructive/10 p-3">
                  <p className="mb-1 text-xs font-medium text-destructive">Error</p>
                  <p className="whitespace-pre-wrap break-words font-mono text-xs">{detail.error}</p>
                </div>
              ) : null}

              <section className="space-y-2">
                <h3 className="text-sm font-semibold">Stored answer</h3>
                <DataViewer value={detail.answer} emptyLabel="No answer was stored for this check." />
              </section>

              <section className="space-y-2">
                <label htmlFor="renderbot-check-note" className="text-sm font-semibold">
                  Moderator note
                </label>
                <Textarea
                  id="renderbot-check-note"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  maxLength={4000}
                  rows={3}
                  placeholder="Add context for other admins. Clearing saves an empty note."
                />
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">{note.length} / 4000</span>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => saveNote.mutate()}
                      disabled={saveNote.isPending || note === (detail.note ?? '')}
                    >
                      {saveNote.isPending ? 'Saving...' : 'Save note'}
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="border-destructive/50 text-destructive hover:bg-destructive/10"
                      onClick={() => setConfirmDelete(true)}
                    >
                      <IconTrash className="mr-1 h-4 w-4" />
                      Delete check
                    </Button>
                  </div>
                </div>
              </section>
            </div>
          ) : null}

          <DialogFooter>
            <Button variant="outline" onClick={onClose}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={`Delete check #${checkId ?? ''}?`}
        description={
          detail
            ? `Permanently delete check #${detail.id} from ${userLabel} (${detail.command}) recorded ${formatDateTime(detail.created_at)}. This cannot be undone.`
            : 'Permanently delete this check. This cannot be undone.'
        }
        confirmLabel="Delete check"
        onConfirm={() => deleteCheck.mutate()}
      />
    </>
  );
};

export default CheckDetailDialog;
