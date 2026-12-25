/**
 * A standalone camera preview, used by the pre-join lobby.
 *
 * Clean, rounded and borderless so the camera frame sits directly on the
 * ambient surface with overlaid translucent device controls.
 */
import { useEffect, useRef } from 'react';
import { VideoOff } from "@/app/components/InkIcons";
import { cn } from '@/app/components/ui/utils';
import { initialsOf } from './MeetFrame';

export interface MeetingPreviewProps {
  stream: MediaStream | null;
  cameraOn: boolean;
  micOn: boolean;
  name: string;
  /** 0–1 (kept optional for callers that want to drive external overlays). */
  level?: number;
  muted?: boolean;
  compact?: boolean;
  className?: string;
  /** Controls or extra content overlaid at the bottom of the frame. */
  footer?: React.ReactNode;
}

export function MeetingPreview({
  stream,
  cameraOn,
  name,
  compact,
  className,
  footer,
}: MeetingPreviewProps) {
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const el = videoRef.current;
    if (!el) return;
    el.srcObject = cameraOn ? stream : null;
    if (cameraOn && stream) void el.play().catch(() => {});
  }, [stream, cameraOn]);

  const showVideo = cameraOn && !!stream;

  return (
    <div className={cn('preflight-preview-shell relative w-full', className)}>
      <div
        className={cn(
          'preflight-preview-frame relative w-full overflow-hidden',
          compact ? 'aspect-[16/10]' : 'aspect-[16/10]',
        )}
      >
        {showVideo ? (
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            aria-label={`${name}'s camera preview`}
            className="absolute inset-0 block size-full scale-[1.01] object-cover"
          />
        ) : (
          <div className="preflight-preview-empty absolute inset-0 flex flex-col items-center justify-center gap-2.5">
            <span className="preflight-preview-initials">{initialsOf(name)}</span>
            <span className="preflight-preview-off-label">
              <VideoOff className="size-3.5" />
              Camera is off
            </span>
          </div>
        )}

        {footer}
      </div>
    </div>
  );
}
