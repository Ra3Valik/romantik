export function Envelope({ name }: { name: string }) {
  return (
    <div className="envelope" aria-hidden="true">
      <div className="env-back" />
      <div className="env-front"><span>Для {name}</span></div>
      <div className="env-flap" />
      <svg className="env-seal" viewBox="0 0 64 64">
        <circle cx="32" cy="32" r="30" />
        <path d="M32 46 18 32a8.5 8.5 0 0 1 14-9 8.5 8.5 0 0 1 14 9Z" />
      </svg>
    </div>
  )
}
