import Sidebar from '@/components/layout/Sidebar'
import { cn } from '@/lib/utils'
import { useStore } from '@/store'

interface MainLayoutProps {
  children: React.ReactNode
  className?: string
  hideGhostCursor?: boolean
}

export default function MainLayout({ children, className }: MainLayoutProps) {
  const { sidebarCollapsed } = useStore()

  return (
    <div className="relative min-h-screen" style={{ backgroundColor: 'var(--app-bg)' }}>
      <Sidebar />
      <main
        className={cn(
          'app-main relative z-10 min-h-screen transition-[margin-left] duration-300 ease-in-out',
          className,
        )}
        style={{ '--sidebar-width': sidebarCollapsed ? '60px' : '240px' } as React.CSSProperties}
      >
        {children}
      </main>
    </div>
  )
}
