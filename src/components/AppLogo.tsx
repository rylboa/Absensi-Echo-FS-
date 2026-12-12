import React from 'react';

export const AppLogo: React.FC = () => (
  <svg
    viewBox="0 0 28 28"
    className="w-6 h-6 text-sky-400 shrink-0"
    fill="none"
    aria-hidden="true"
  >
    <rect
      x="2"
      y="2"
      width="24"
      height="24"
      rx="6"
      stroke="currentColor"
      strokeWidth="2"
    />
    <path
      d="M8.5 14.5L12 18L19.5 10"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);
