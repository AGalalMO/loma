'use client';

import type { EmployeeDto, OrgChartNode } from '@hrms/shared';
import { useMemo, useState } from 'react';
import { Icon, Spinner } from '@/components/icons';
import { Avatar, Button, Card, PageHeader, cn } from '@/components/ui';
import { useI18n } from '@/lib/i18n/provider';
import { can, useMe } from '@/lib/session';
import { fetchEmployee, useOrgChart } from './api';
import { EmployeeDrawer } from './EmployeeDrawer';
import { LoginCreatedDialog } from './LoginCreatedDialog';

interface Tree {
  roots: OrgChartNode[];
  reports: Map<string, OrgChartNode[]>;
  /** Everyone under a person, at any depth. */
  size: Map<string, number>;
}

/**
 * The reporting tree, top-down. Managers are cards with their sub-teams side by side; the people in a
 * team who manage nobody sit together in one team box under their manager, wrapping onto rows rather
 * than stretching into one long line.
 */
export function OrgChartPage() {
  const { t } = useI18n();
  const { data: me } = useMe();
  const chart = useOrgChart();
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<EmployeeDto | undefined>(undefined);
  const [login, setLogin] = useState<{ email: string; password: string } | null>(null);

  const tree = useMemo<Tree>(() => {
    const nodes = chart.data ?? [];
    const ids = new Set(nodes.map((n) => n.id));
    const reports = new Map<string, OrgChartNode[]>();
    const roots: OrgChartNode[] = [];
    for (const node of nodes) {
      // A manager who left (not on the chart) leaves their team at the top.
      if (node.managerId && ids.has(node.managerId)) {
        reports.set(node.managerId, [...(reports.get(node.managerId) ?? []), node]);
      } else {
        roots.push(node);
      }
    }
    const size = new Map<string, number>();
    const count = (id: string): number => {
      const total = (reports.get(id) ?? []).reduce((sum, r) => sum + 1 + count(r.id), 0);
      size.set(id, total);
      return total;
    };
    roots.forEach((r) => count(r.id));
    return { roots, reports, size };
  }, [chart.data]);

  const toggle = (id: string) =>
    setCollapsed((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const openPerson = async (id: string) => {
    const employee = await fetchEmployee(id).catch(() => null);
    if (employee) setOpen(employee);
  };

  const managers = [...tree.reports.keys()];

  return (
    <>
      <PageHeader
        title={t('employees.orgChart')}
        description={t('employees.orgChartHint')}
        actions={
          <>
            <Button variant="secondary" size="sm" onClick={() => setCollapsed(new Set())}>
              {t('employees.expandAll')}
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setCollapsed(new Set(managers))}>
              {t('employees.collapseAll')}
            </Button>
          </>
        }
      />
      <Card className="overflow-auto p-6">
        {chart.isPending ? (
          <div className="flex justify-center p-6">
            <Spinner />
          </div>
        ) : chart.isError ? (
          <p className="text-sm text-danger">{t('common.loadFailed')}</p>
        ) : tree.roots.length === 0 ? (
          <p className="text-sm text-ink-3">{t('common.noResults')}</p>
        ) : (
          <div className="org-tree mx-auto w-max min-w-full">
            <ul>
              {tree.roots.map((node) => (
                <Branch
                  key={node.id}
                  node={node}
                  tree={tree}
                  collapsed={collapsed}
                  onToggle={toggle}
                  onOpen={openPerson}
                />
              ))}
            </ul>
          </div>
        )}
      </Card>
      <EmployeeDrawer
        employee={open}
        readOnly={!can(me, 'core.employees.manage')}
        onClose={() => setOpen(undefined)}
        onLogin={setLogin}
      />
      <LoginCreatedDialog login={login} onClose={() => setLogin(null)} />
    </>
  );
}

function Branch({
  node,
  tree,
  collapsed,
  onToggle,
  onOpen,
}: {
  node: OrgChartNode;
  tree: Tree;
  collapsed: Set<string>;
  onToggle: (id: string) => void;
  onOpen: (id: string) => void;
}) {
  const team = tree.reports.get(node.id) ?? [];
  const leads = team.filter((r) => tree.reports.has(r.id));
  const members = team.filter((r) => !tree.reports.has(r.id));
  const isOpen = !collapsed.has(node.id);

  return (
    <li>
      <PersonCard
        node={node}
        teamSize={tree.size.get(node.id) ?? 0}
        direct={team.length}
        open={isOpen}
        onToggle={team.length ? () => onToggle(node.id) : undefined}
        onOpen={() => onOpen(node.id)}
      />
      {isOpen && team.length > 0 && (
        <ul>
          {members.length > 0 && (
            <li>
              <TeamBox members={members} onOpen={onOpen} />
            </li>
          )}
          {leads.map((lead) => (
            <Branch
              key={lead.id}
              node={lead}
              tree={tree}
              collapsed={collapsed}
              onToggle={onToggle}
              onOpen={onOpen}
            />
          ))}
        </ul>
      )}
    </li>
  );
}

function PersonCard({
  node,
  teamSize,
  direct,
  open,
  onToggle,
  onOpen,
}: {
  node: OrgChartNode;
  teamSize: number;
  direct: number;
  open: boolean;
  onToggle?: () => void;
  onOpen: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="relative z-10 w-60 rounded-xl border border-line bg-surface text-start shadow-[0_1px_2px_rgb(11_15_14/0.04)]">
      <button
        type="button"
        onClick={onOpen}
        className="flex w-full items-center gap-3 rounded-t-xl p-3 text-start transition-colors duration-100 hover:bg-surface-low"
      >
        <Avatar name={node.name} />
        <span className="min-w-0">
          <span className="block truncate font-medium">{node.name}</span>
          <span className="block truncate text-[13px] text-ink-2">{node.jobTitle ?? '—'}</span>
        </span>
      </button>
      <div className="flex items-center justify-between gap-2 border-t border-line px-3 py-2">
        {node.department ? (
          <span className="truncate rounded-full bg-brand-soft px-2 py-0.5 text-label font-medium text-brand-on-soft">
            {node.department}
          </span>
        ) : (
          <span />
        )}
        {onToggle && (
          <button
            type="button"
            onClick={onToggle}
            aria-expanded={open}
            title={t('employees.teamOf', { direct, total: teamSize })}
            className="flex shrink-0 items-center gap-1 rounded-full border border-line px-2 py-0.5 text-label font-medium text-ink-2 hover:bg-surface-low"
          >
            <Icon name="users" size={14} />
            <span className="tabular-nums">{teamSize}</span>
            <Icon name="chevronDown" size={14} className={cn('transition-transform', !open && '-rotate-90 rtl:rotate-90')} />
          </button>
        )}
      </div>
    </div>
  );
}

/** The people in a team who manage nobody: one box, wrapping into up to three columns. */
function TeamBox({ members, onOpen }: { members: OrgChartNode[]; onOpen: (id: string) => void }) {
  const { t } = useI18n();
  const columns = members.length > 8 ? 'grid-cols-3' : members.length > 3 ? 'grid-cols-2' : 'grid-cols-1';
  return (
    <div className="relative z-10 rounded-xl border border-line bg-surface-low p-2">
      <p className="px-2 pt-1 pb-2 text-label font-medium text-ink-2">
        {t('employees.teamMembers', { count: members.length })}
      </p>
      <div role="list" className={cn('grid gap-1', columns)}>
        {members.map((m) => (
          <div role="listitem" key={m.id}>
            <button
              type="button"
              onClick={() => onOpen(m.id)}
              className="flex w-52 items-center gap-2.5 rounded-lg bg-surface px-2.5 py-2 text-start transition-colors duration-100 hover:bg-brand-soft"
            >
              <Avatar name={m.name} size="sm" />
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">{m.name}</span>
                <span className="block truncate text-[12px] text-ink-2">
                  {[m.jobTitle, m.department].filter(Boolean).join(' · ') || '—'}
                </span>
              </span>
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
