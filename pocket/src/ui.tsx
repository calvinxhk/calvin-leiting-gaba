import { useEffect, useRef, type ReactNode, type ButtonHTMLAttributes } from "react";
import { X, ChevronLeft, LoaderCircle, CheckCircle2, CircleHelp, AudioLines } from "lucide-react";
import { labels, type Stage } from "./model.ts";

export function IconButton({
  name,
  children,
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { name: string }) {
  return (
    <button type="button" aria-label={name} title={name} className={"icon " + className} {...props}>
      {children}
    </button>
  );
}
export function Logo() {
  return (
    <span className="logo">
      <img src="orbit.png" width="34" height="34" alt="" />
      <strong>星港</strong>
      <span>ORBIT</span>
    </span>
  );
}
export function Back({ onClick }: { onClick: () => void }) {
  return (
    <IconButton name="返回" onClick={onClick}>
      <ChevronLeft size={24} />
    </IconButton>
  );
}
export function StageIcon({ stage }: { stage: Stage }) {
  const Icon = stage === "running" ? AudioLines : stage === "attention" ? CircleHelp : CheckCircle2;
  return <Icon aria-hidden="true" size={17} className={"stage " + stage} />;
}
export function StageLabel({ stage }: { stage: Stage }) {
  return (
    <span className={"stage inline " + stage}>
      <StageIcon stage={stage} />
      {labels[stage]}
    </span>
  );
}
export function Spinner() {
  return <LoaderCircle className="spinner" aria-hidden="true" size={19} />;
}
export function Modal({
  title,
  children,
  close,
  wide = false,
}: {
  title: string;
  children: ReactNode;
  close: () => void;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      aria-label={title}
      className={wide ? "wide" : ""}
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="sheet">
        <div className="sheetHead">
          <h2>{title}</h2>
          <IconButton name="关闭" onClick={close}>
            <X />
          </IconButton>
        </div>
        <div className="sheetBody">{children}</div>
      </div>
    </dialog>
  );
}
export function Problem({ children }: { children: ReactNode }) {
  return (
    <p className="problem" role="alert">
      {children}
    </p>
  );
}
export function Blank({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
