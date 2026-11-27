import { useRef, type ReactNode } from "react";
import { Button } from "@/components/ui/button";

export function Stepper({
  label,
  value,
  hint,
  onDec,
  onInc,
  decLabel,
  incLabel,
}: {
  label: string;
  value: string;
  hint?: string;
  onDec: () => void;
  onInc: () => void;
  decLabel: string;
  incLabel: string;
}) {
  return (
    <div className="flex items-center gap-1">
      <RepeatButton label={decLabel} onStep={onDec}>－</RepeatButton>
      <div className="min-w-16 text-center">
        <div className="text-[11px] leading-none text-muted-foreground">{label}</div>
        <div className="text-sm font-bold tabular-nums">{value}</div>
        {hint ? <div className="text-[10px] leading-tight text-muted-foreground">{hint}</div> : null}
      </div>
      <RepeatButton label={incLabel} onStep={onInc}>＋</RepeatButton>
    </div>
  );
}

function RepeatButton({ onStep, label, children }: { onStep: () => void; label: string; children: ReactNode }) {
  const action = useRef(onStep);
  const hold = useRef<number>(0);
  const repeat = useRef<number>(0);

  const stop = () => {
    window.clearTimeout(hold.current);
    window.clearInterval(repeat.current);
  };

  return (
    <Button
      type="button"
      variant="outline"
      className="step-btn bg-white"
      aria-label={label}
      onPointerDown={(event) => {
        event.preventDefault();
        action.current = onStep;
        action.current();
        stop();
        hold.current = window.setTimeout(() => {
          repeat.current = window.setInterval(() => action.current(), 90);
        }, 360);
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onPointerLeave={stop}
    >
      {children}
    </Button>
  );
}
