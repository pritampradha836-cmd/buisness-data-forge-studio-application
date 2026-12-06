import React from 'react';
import { Loader2, LogOut } from 'lucide-react';
import type { User } from 'firebase/auth';

interface GoogleSignInButtonProps {
  user: User | null;
  hasWorkspaceToken: boolean;
  loading?: boolean;
  compact?: boolean;
  onSignIn: () => void;
  onSignOut?: () => void;
}

export const GoogleSignInButton: React.FC<GoogleSignInButtonProps> = ({
  user,
  hasWorkspaceToken,
  loading = false,
  compact = false,
  onSignIn,
  onSignOut,
}) => {
  if (user && hasWorkspaceToken) {
    return (
      <div className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 min-w-0">
        {user.photoURL ? (
          <img
            src={user.photoURL}
            alt={user.displayName || 'Google user'}
            referrerPolicy="no-referrer"
            className="w-5 h-5 rounded-full object-cover shrink-0"
          />
        ) : (
          <span className="w-5 h-5 rounded-full bg-blue-600 text-white text-[10px] font-semibold flex items-center justify-center shrink-0">
            {(user.displayName || user.email || 'G')[0].toUpperCase()}
          </span>
        )}
        {!compact && (
          <span className="text-xs font-medium text-slate-700 dark:text-slate-200 truncate max-w-[140px]">
            {user.displayName || user.email}
          </span>
        )}
        {onSignOut && (
          <button
            type="button"
            onClick={onSignOut}
            title="Sign out of Google"
            className="p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        )}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onSignIn}
      disabled={loading}
      className="inline-flex items-center justify-center gap-2.5 h-9 px-3.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-100 text-xs font-medium shadow-2xs transition-colors disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
    >
      {loading ? (
        <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
      ) : (
        <svg
          version="1.1"
          xmlns="http://www.w3.org/2000/svg"
          viewBox="0 0 48 48"
          className="w-4 h-4 shrink-0 block"
          aria-hidden="true"
        >
          <path
            fill="#EA4335"
            d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"
          />
          <path
            fill="#4285F4"
            d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"
          />
          <path
            fill="#FBBC05"
            d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"
          />
          <path
            fill="#34A853"
            d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"
          />
          <path fill="none" d="M0 0h48v48H0z" />
        </svg>
      )}
      <span>
        {loading
          ? 'Signing in...'
          : user && !hasWorkspaceToken
          ? 'Reconnect Google'
          : 'Sign in with Google'}
      </span>
    </button>
  );
};
