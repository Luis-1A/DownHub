      import React from 'react';

export function FundoCenario() {
  return (
    <>
      {/* Dynamic Aurora background orbs */}
      <div className="aurora" aria-hidden="true">
        <i />
        <i />
      </div>

      {/* Forest silhouette footer scenery */}
      <svg className="floresta" viewBox="0 0 400 120" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
        <path d="M0 120V92C60 74 120 98 200 88S340 72 400 90V120Z" fill="#0d1a16" />
        <g fill="#09130f">
          <path d="M-7 120L10 48L27 120Z" />
          <path d="M-3 97.5L10 30L23 97.5Z" />
          <path d="M27 120L44 60L61 120Z" />
          <path d="M31 102.9L44 42L57 102.9Z" />
          <path d="M69 120L86 42L103 120Z" />
          <path d="M73 94.8L86 24L99 94.8Z" />
          <path d="M113 120L130 58L147 120Z" />
          <path d="M117 102.0L130 40L143 102.0Z" />
          <path d="M159 120L176 68L193 120Z" />
          <path d="M163 106.5L176 50L189 106.5Z" />
          <path d="M219 120L236 64L253 120Z" />
          <path d="M223 104.7L236 46L249 104.7Z" />
          <path d="M265 120L282 46L299 120Z" />
          <path d="M269 96.6L282 28L295 96.6Z" />
          <path d="M309 120L326 60L343 120Z" />
          <path d="M313 102.9L326 42L339 102.9Z" />
          <path d="M349 120L366 42L383 120Z" />
          <path d="M353 94.8L366 24L379 94.8Z" />
          <path d="M379 120L396 56L413 120Z" />
          <path d="M383 101.1L396 38L409 101.1Z" />
        </g>
      </svg>

      {/* Floating fireflies */}
      <i className="vaga" style={{ left: '12%', top: '58%' }} />
      <i className="vaga" style={{ left: '80%', top: '44%', animationDelay: '2s' }} />
      <i className="vaga" style={{ left: '62%', top: '72%', animationDelay: '4s' }} />
      <i className="vaga" style={{ left: '30%', top: '80%', animationDelay: '1s' }} />
    </>
  );
}

