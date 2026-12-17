'use client';
import { type ButtonHTMLAttributes, type CSSProperties, type ReactNode } from 'react';

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  children: ReactNode;
  /** 'primary' = filled accent w/ glow; 'ghost' = hairline outline */
  variant?: 'primary' | 'ghost';
  size?: 'sm' | 'md';
  style?: CSSProperties;
}

/**
 * Accent button with the space-journey glow. Inline-styled (reset gotcha).
 */
export function GlowButton({ children, variant = 'primary', size = 'md', style, className = '', ...rest }: Props) {
  const cls = ['app-btn', variant === 'ghost' ? 'app-secondary' : '', size === 'sm' ? 'app-sm' : '', className].filter(Boolean).join(' ');
  return <button {...rest} className={cls} style={style}>{children}</button>;
}
