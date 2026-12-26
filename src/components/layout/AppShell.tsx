import React, { useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Cpu,
  FolderOpen,
  HelpCircle,
  Home,
  Languages,
  Menu,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PlayCircle,
  RotateCcw,
  Settings,
  Sun,
  Wand2,
  X,
} from 'lucide-react';
import type { AppView, Language, ThemeMode } from '../../types';
import { useI18n } from '../../i18n';
import { cn } from '../../utils/cn';
import { OfflineBanner } from '../pwa/OfflineBanner';
import { PWAInstallButton } from '../pwa/PWAInstallButton';

interface AppShellProps {
  activeView: AppView;
  onNavigate: (view: AppView) => void;
  sidebarCollapsed: boolean;
  onToggleCollapse: () => void;
  theme: ThemeMode;
  effectiveTheme: 'light' | 'dark';
  onChangeTheme: (theme: ThemeMode) => void;
  onChangeLanguage: (lang: Language) => void;
  hasActiveQuiz: boolean;
  hasResults: boolean;
  children: React.ReactNode;
}

export const AppShell: React.FC<AppShellProps> = ({
  activeView,
  onNavigate,
  sidebarCollapsed,
  onToggleCollapse,
  effectiveTheme,
  onChangeTheme,
  onChangeLanguage,
  hasActiveQuiz,
  hasResults,
  children,
}) => {
  const { t, language, isRtl } = useI18n();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const primaryNav: { id: AppView; label: string; icon: React.ReactNode; show?: boolean }[] = [
    { id: 'dashboard', label: t.nav.dashboard, icon: <Home className="h-[18px] w-[18px]" /> },
    { id: 'library', label: t.nav.library, icon: <FolderOpen className="h-[18px] w-[18px]" /> },
    { id: 'reader', label: t.nav.reader, icon: <BookOpen className="h-[18px] w-[18px]" /> },
    { id: 'generator', label: t.nav.generator, icon: <Wand2 className="h-[18px] w-[18px]" /> },
    {
      id: 'quiz',
      label: t.nav.quiz,
      icon: <PlayCircle className="h-[18px] w-[18px]" />,
      show: hasActiveQuiz || activeView === 'quiz',
    },
    {
      id: 'results',
      label: t.nav.results,
      icon: <BarChart3 className="h-[18px] w-[18px]" />,
      show: hasResults || activeView === 'results',
    },
    { id: 'revision', label: t.nav.revision, icon: <RotateCcw className="h-[18px] w-[18px]" /> },
    { id: 'analytics', label: t.nav.analytics, icon: <BarChart3 className="h-[18px] w-[18px]" /> },
  ];

  const secondaryNav: { id: AppView; label: string; icon: React.ReactNode }[] = [
    { id: 'providers', label: t.nav.providers, icon: <Cpu className="h-[18px] w-[18px]" /> },
    { id: 'settings', label: t.nav.settings, icon: <Settings className="h-[18px] w-[18px]" /> },
    { id: 'help', label: t.nav.help, icon: <HelpCircle className="h-[18px] w-[18px]" /> },
  ];

  const mobileTabs: { id: AppView; label: string; icon: React.ReactNode }[] = [
    { id: 'dashboard', label: t.nav.dashboard, icon: <Home className="h-5 w-5" /> },
    { id: 'library', label: t.nav.library, icon: <FolderOpen className="h-5 w-5" /> },
    { id: 'generator', label: t.nav.generator, icon: <Wand2 className="h-5 w-5" /> },
    { id: 'revision', label: t.nav.revision, icon: <RotateCcw className="h-5 w-5" /> },
    { id: 'analytics', label: t.nav.analytics, icon: <BarChart3 className="h-5 w-5" /> },
  ];

  const handleSelect = (view: AppView) => {
    onNavigate(view);
    setMobileMenuOpen(false);
  };

  const viewTitle = (() => {
    switch (activeView) {
      case 'dashboard': return t.nav.dashboard;
      case 'library': return t.nav.library;
      case 'reader': return t.nav.reader;
      case 'generator': return t.nav.generator;
      case 'quiz': return t.nav.quiz;
      case 'results': return t.nav.results;
      case 'revision': return t.nav.revision;
      case 'analytics': return t.nav.analytics;
      case 'providers': return t.nav.providers;
      case 'settings': return t.nav.settings;
      case 'help': return t.nav.help;
    }
  })();

  const renderNavItem = (item: { id: AppView; label: string; icon: React.ReactNode }, collapsed: boolean) => {
    const active = activeView === item.id;
    return (
      <button
        key={item.id}
        type="button"
        onClick={() => handleSelect(item.id)}
        title={collapsed ? item.label : undefined}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors cursor-pointer whitespace-nowrap min-h-[40px]',
          collapsed && 'justify-center px-2',
          active
            ? 'bg-[#EBF1FE] text-[#1D4ED8] dark:bg-[#1D4ED8]/20 dark:text-[#60A5FA]'
            : 'text-[#475569] hover:bg-[#F1F3F6] hover:text-[#0F172A] dark:text-[#94A3B8] dark:hover:bg-[#1A1E28] dark:hover:text-[#F1F5F9]'
        )}
      >
        <span className="shrink-0">{item.icon}</span>
        {!collapsed && <span className="truncate">{item.label}</span>}
      </button>
    );
  };

  return (
    <div className="flex min-h-screen w-full bg-[#F6F7F9] text-[#0F172A] dark:bg-[#0B0D12] dark:text-[#F1F5F9]">
      {/* Desktop Sidebar */}
      <aside
        aria-label="Primary navigation"
        className={cn(
          'hidden md:flex flex-col border-e border-[#E3E7EE] dark:border-[#232836] bg-white dark:bg-[#10131A] transition-[width] duration-200 shrink-0 sticky top-0 h-screen',
          sidebarCollapsed ? 'w-[72px]' : 'w-[248px]'
        )}
      >
        <div
          className={cn(
            'flex h-14 items-center border-b border-[#E3E7EE] dark:border-[#232836] px-4',
            sidebarCollapsed ? 'justify-center' : 'justify-between'
          )}
        >
          {!sidebarCollapsed && (
            <button
              type="button"
              onClick={() => handleSelect('dashboard')}
              className="text-[15px] font-semibold tracking-tight text-[#0F172A] dark:text-[#F1F5F9] whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t.app.name}
            </button>
          )}
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={sidebarCollapsed ? t.nav.expandSidebar : t.nav.collapseSidebar}
            className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#F1F3F6] hover:text-[#0F172A] dark:hover:bg-[#1A1E28] dark:hover:text-[#F1F5F9] cursor-pointer"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className={cn('h-4 w-4', isRtl && 'rotate-180')} />
            ) : (
              <PanelLeftClose className={cn('h-4 w-4', isRtl && 'rotate-180')} />
            )}
          </button>
        </div>

        <nav className="flex flex-1 flex-col justify-between overflow-y-auto px-3 py-4">
          <div className="space-y-1">
            {primaryNav
              .filter((item) => item.show !== false)
              .map((item) => renderNavItem(item, sidebarCollapsed))}
          </div>

          <div className="mt-6 space-y-1 border-t border-[#E3E7EE] dark:border-[#232836] pt-4">
            {secondaryNav.map((item) => renderNavItem(item, sidebarCollapsed))}
            {!sidebarCollapsed && (
              <div className="pt-2 px-1">
                <PWAInstallButton compact />
              </div>
            )}
          </div>
        </nav>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 z-50 flex md:hidden bg-black/40 backdrop-blur-[2px]"
          onClick={() => setMobileMenuOpen(false)}
        >
          <aside
            className="flex h-full w-[272px] max-w-[82vw] flex-col bg-white dark:bg-[#10131A] border-e border-[#E3E7EE] dark:border-[#232836] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex h-14 items-center justify-between border-b border-[#E3E7EE] dark:border-[#232836] px-4">
              <span className="text-[15px] font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
                {t.app.name}
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label={t.nav.closeMenu}
                className="rounded-lg p-1.5 text-[#64748B] hover:bg-[#F1F3F6] dark:hover:bg-[#1A1E28] cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <nav className="flex flex-1 flex-col justify-between overflow-y-auto px-3 py-4">
              <div className="space-y-1">
                {primaryNav
                  .filter((item) => item.show !== false)
                  .map((item) => renderNavItem(item, false))}
              </div>
              <div className="mt-6 space-y-1 border-t border-[#E3E7EE] dark:border-[#232836] pt-4">
                {secondaryNav.map((item) => renderNavItem(item, false))}
                <div className="pt-2 px-1">
                  <PWAInstallButton compact />
                </div>
              </div>
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <OfflineBanner />

        {/* Compact Single-Row Contextual Top Bar */}
        <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-4 border-b border-[#E3E7EE] dark:border-[#232836] bg-white/90 dark:bg-[#10131A]/90 px-4 md:px-6 backdrop-blur-md">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label={t.nav.openMenu}
              className="md:hidden rounded-lg p-2 text-[#475569] hover:bg-[#F1F3F6] dark:text-[#CBD5E1] dark:hover:bg-[#1A1E28] cursor-pointer"
            >
              <Menu className="h-5 w-5" />
            </button>
            <h1 className="truncate text-sm font-semibold text-[#0F172A] dark:text-[#F1F5F9]">
              {viewTitle}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => onChangeLanguage(language === 'en' ? 'fa' : 'en')}
              aria-label={t.settings.languageLabel}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#E3E7EE] dark:border-[#232836] bg-white dark:bg-[#13161E] px-2.5 py-1.5 text-xs font-medium text-[#334155] dark:text-[#CBD5E1] hover:bg-[#F1F3F6] dark:hover:bg-[#1A1E28] cursor-pointer whitespace-nowrap min-h-[34px]"
            >
              <Languages className="h-3.5 w-3.5 shrink-0" />
              <span>{language === 'en' ? 'فارسی' : 'English'}</span>
            </button>

            <button
              type="button"
              onClick={() => onChangeTheme(effectiveTheme === 'dark' ? 'light' : 'dark')}
              aria-label={t.settings.themeLabel}
              className="inline-flex items-center justify-center rounded-lg border border-[#E3E7EE] dark:border-[#232836] bg-white dark:bg-[#13161E] p-2 text-[#334155] dark:text-[#CBD5E1] hover:bg-[#F1F3F6] dark:hover:bg-[#1A1E28] cursor-pointer min-h-[34px] min-w-[34px]"
            >
              {effectiveTheme === 'dark' ? (
                <Sun className="h-4 w-4" />
              ) : (
                <Moon className="h-4 w-4" />
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 w-full max-w-[1360px] mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 md:pb-10">
          {children}
        </main>

        {/* Mobile Bottom Navigation (compact height <= 60px to stay well below 15% cap) */}
        <nav
          aria-label="Mobile quick navigation"
          className="md:hidden fixed bottom-0 inset-x-0 z-30 flex h-[60px] items-center justify-around border-t border-[#E3E7EE] dark:border-[#232836] bg-white/95 dark:bg-[#10131A]/95 backdrop-blur-md px-1"
        >
          {mobileTabs.map((tab) => {
            const active = activeView === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelect(tab.id)}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex flex-1 flex-col items-center justify-center gap-0.5 py-1.5 text-[10px] font-medium transition-colors cursor-pointer min-w-0',
                  active
                    ? 'text-[#1D4ED8] dark:text-[#60A5FA]'
                    : 'text-[#64748B] dark:text-[#94A3B8]'
                )}
              >
                {tab.icon}
                <span className="truncate max-w-full px-1">{tab.label}</span>
              </button>
            );
          })}
        </nav>
      </div>
    </div>
  );
};
