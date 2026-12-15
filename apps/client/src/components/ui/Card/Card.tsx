import { cn } from '@/lib/utils'

interface CardProps extends React.HTMLAttributes<HTMLDivElement> {
  glass?: boolean
  hover?: boolean
}

export default function Card({ className, glass = false, hover = false, children, ...props }: CardProps) {
  return (
    <div
      className={cn(
        'rounded-2xl transition-all duration-200',
        glass ? 'glass' : '',
        hover && 'hover:-translate-y-0.5 hover:border-white/[0.12] hover:shadow-soft-lg',
        className
      )}
      style={{
        backgroundColor: 'var(--app-surface-1)',
        border: '1px solid var(--app-border)',
      }}
      {...props}
    >
      {children}
    </div>
  )
}
