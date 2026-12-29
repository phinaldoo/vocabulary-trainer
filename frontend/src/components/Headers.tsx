import type { ReactNode } from 'react';

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return <header className="page-header"><h1>{title}</h1>{children}</header>;
}

/** `text` is for data that identifies the panel, not for explanations. */
export function PanelHeader({ title, text, stacks = false, children }: { title: string; text?: ReactNode; stacks?: boolean; children?: ReactNode }) {
  return <header className={stacks ? 'panel-header stacks' : 'panel-header'}>
    <div><h2>{title}</h2>{text && <p>{text}</p>}</div>
    {children}
  </header>;
}
