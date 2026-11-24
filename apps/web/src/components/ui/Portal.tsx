import React, { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';

export interface PortalProps {
  children: React.ReactNode;
  /** Lock background body scrolling while portal content is mounted */
  lockScroll?: boolean;
  /** Callback when user hits Escape key */
  onEscape?: () => void;
  /** Trap focus within container */
  trapFocus?: boolean;
}

export const Portal: React.FC<PortalProps> = ({
  children,
  lockScroll = true,
  onEscape,
  trapFocus = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  // Scroll lock
  useEffect(() => {
    if (!lockScroll) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, [lockScroll]);

  // Escape key handler
  useEffect(() => {
    if (!onEscape) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onEscape();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onEscape]);

  // Focus trap
  useEffect(() => {
    if (!trapFocus || !containerRef.current) return;
    const el = containerRef.current;
    const focusableElements = el.querySelectorAll<HTMLElement>(
      'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
    );
    const firstElement = focusableElements[0];
    const lastElement = focusableElements[focusableElements.length - 1];

    if (firstElement) {
      firstElement.focus();
    }

    const handleTabKey = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;

      if (e.shiftKey) {
        if (document.activeElement === firstElement) {
          lastElement?.focus();
          e.preventDefault();
        }
      } else {
        if (document.activeElement === lastElement) {
          firstElement?.focus();
          e.preventDefault();
        }
      }
    };

    el.addEventListener('keydown', handleTabKey);
    return () => el.removeEventListener('keydown', handleTabKey);
  }, [trapFocus]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div id="portal-root" ref={containerRef} className="portal-root contents">
      {children}
    </div>,
    document.body,
  );
};
