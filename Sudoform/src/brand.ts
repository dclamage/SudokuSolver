// Share the same mark between the editor, the browser tab and the offline build.
export const mark = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" aria-hidden="true">
  <rect x="1" y="1" width="13.5" height="13.5" rx="3.2" fill="#6442eb"/>
  <rect x="17.5" y="17.5" width="13.5" height="13.5" rx="3.2" fill="#6442eb"/>
  <rect x="1" y="17.5" width="13.5" height="13.5" rx="3.2" fill="#d9d0ff"/>
  <g transform="translate(5.2 26.8) rotate(-45)">
    <path d="M0 0 7-4h22q2 0 2 2v4q0 2-2 2H7Z" fill="white" stroke="white" stroke-width="3" stroke-linejoin="round"/>
    <path d="M0 0 7-4h19v8H7Z" fill="#ffbf42"/>
    <path d="M7 0h19v4H7Z" fill="#f1911c"/>
    <path d="m0 0 7-4v8Z" fill="#ffe1af"/>
    <path d="m0 0 3.8-2.2v4.4Z" fill="#241b49"/>
    <path d="M25-4h5q2 0 2 2v4q0 2-2 2h-5Z" fill="#4327ac"/>
    <path d="M24-4v8" stroke="white" stroke-width="2"/>
  </g>
</svg>`;

export const signature = "Pencilshire <em>by Rangsk</em>";
export const wordmark = `<span class="wordmark">${mark}<span>${signature}</span></span>`;
