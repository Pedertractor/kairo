/**
 * Makes one person supervisor (day and night) of a set of cost centers, so the
 * leaders of those cost centers show up for them in Kairo.
 *
 * It only writes this person's own rows: entries in `supervisor_cost_centers` for
 * their unit + badge and, if needed, their role (USER/LEADER → SUPERVISOR). It never
 * touches `cost_centers`, so the base API supervisors keep all their leaders and the
 * daily cost-center sync does not undo it.
 *
 * Dry-run by default: prints how it will look and changes nothing.
 *
 * Compiled by `npm run build` to dist/scripts/set-supervisor.js, so it runs with
 * plain node in the container (no TypeScript there):
 *
 *   node dist/scripts/set-supervisor.js --card 2085 --unit PEDERTRACTOR --all            # simulate
 *   node dist/scripts/set-supervisor.js --card 2085 --unit PEDERTRACTOR --all --apply    # write
 *   node dist/scripts/set-supervisor.js --card 2085 --unit PEDERTRACTOR --remove --apply # undo
 *
 * In development: npm run db:set-supervisor -- <same flags> (runs the .ts with tsx).
 * --from-api simulates against the base API instead of the DB.
 *
 * Scope: --all | --cost-centers 8032,8038
 * Optional: --unit PEDERTRACTOR|TRACTOR (inferred from the cost centers when omitted),
 *           --name "FULL NAME", --out report.md
 */
import 'dotenv/config';
import { writeFileSync } from 'node:fs';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient, UserRole } from '../generated/client.js';
import { externalApi } from '../lib/external-api.js';
import { HierarchyRepository } from '../repositories/hierarchy.repository.js';
import { EmployeeService } from '../services/employee.service.js';
import {
  assignUnits,
  collectSupervisorLeaderLinks,
  normalizeCard,
  toCostCenterSyncItem,
  withSupervisor,
  type CostCenterHierarchyRow,
  type HierarchyPerson,
  type HierarchyUnit,
  type SupervisorLeaderLink,
} from '../utils/cost-center-hierarchy.js';

type Row = CostCenterHierarchyRow & { id?: string };

function parseArgs(argv: string[]) {
  const args = new Map<string, string | true>();

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith('--')) continue;
    const [key, inline] = token.slice(2).split('=', 2);
    const next = argv[i + 1];
    if (inline !== undefined) args.set(key, inline);
    else if (next && !next.startsWith('--')) args.set(key, (i++, next));
    else args.set(key, true);
  }

  const str = (key: string) => (typeof args.get(key) === 'string' ? (args.get(key) as string) : null);
  const card = normalizeCard(str('card'));
  const unit = str('unit')?.toUpperCase() ?? null;
  const costCenters = str('cost-centers')
    ?.split(',')
    .map((code) => code.trim().replace(/^0/, ''))
    .filter(Boolean);
  const scopes = [args.has('all'), !!costCenters?.length, args.has('remove')].filter(Boolean);

  if (!card) throw new Error('Informe --card <crachá>.');
  if (unit && unit !== 'PEDERTRACTOR' && unit !== 'TRACTOR') throw new Error('--unit deve ser PEDERTRACTOR ou TRACTOR.');
  if (scopes.length !== 1) throw new Error('Escolha um: --all, --cost-centers a,b,c ou --remove.');
  if (args.has('apply') && args.has('from-api')) throw new Error('--from-api é só para simular; --apply grava a partir do banco.');
  if (args.has('apply') && !unit) throw new Error('Com --apply, informe --unit PEDERTRACTOR ou TRACTOR (o mesmo crachá existe nas duas unidades).');

  return {
    card,
    unit: unit as HierarchyUnit | null,
    name: str('name'),
    scope: args.has('all') ? ('all' as const) : args.has('remove') ? ('remove' as const) : ('list' as const),
    costCenters: costCenters ?? [],
    apply: args.has('apply'),
    fromApi: args.has('from-api'),
    out: str('out'),
  };
}

async function loadRowsFromApi(): Promise<Row[]> {
  // Same mapping and unit resolution the real sync uses.
  const body = await externalApi.get<unknown>('/cost-center/list');
  const list = Array.isArray(body) ? body : [];
  const unique = new Map(
    list.flatMap((item) => {
      const mapped = toCostCenterSyncItem(item);
      return mapped ? [[mapped.costCenter, mapped] as const] : [];
    }),
  );
  const { items } = assignUnits([...unique.values()], await new EmployeeService().listIdentities());
  return items;
}

/** Unit and name of the person, taken from any slot of the cost centers that has this badge. */
function inferPerson(rows: Row[], card: string, unit: HierarchyUnit | null, name: string | null) {
  const seen = new Map<HierarchyUnit, string | null>();

  for (const row of rows) {
    for (const slot of ['leaderDay', 'leaderNight', 'supervisorDay', 'supervisorNight'] as const) {
      const slotUnit = row[`${slot}Unit`];
      if (row[`${slot}Card`] === card && slotUnit && (!unit || slotUnit === unit)) {
        seen.set(slotUnit, row[`${slot}Name`]);
      }
    }
  }

  if (!unit && seen.size > 1) throw new Error(`Crachá ${card} aparece nas duas unidades; informe --unit.`);
  const resolvedUnit = unit ?? [...seen.keys()][0];
  if (!resolvedUnit) throw new Error(`Não achei a unidade do crachá ${card} nos centros de custo; informe --unit.`);

  return { unit: resolvedUnit, card, name: name ?? seen.get(resolvedUnit) ?? null };
}

const linkKey = (link: SupervisorLeaderLink) => `${link.leaderUnit ?? '?'}:${link.leaderCard}`;

/** Same rule as HierarchyRepository.findLeadersOfSupervisor. */
function leadersOf(rows: Row[], assignedCodes: Set<string>, person: HierarchyPerson) {
  return collectSupervisorLeaderLinks(
    rows.map((row) => (assignedCodes.has(row.costCenter) ? withSupervisor(row, person) : row)),
    person,
  );
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }) });
  // With --from-api the DB is optional: it only adds the Kairo user check.
  const fromDb = <T,>(query: () => Promise<T>, fallback: T) =>
    query().catch((error: unknown) => {
      if (!opts.fromApi) throw error;
      return fallback;
    });

  try {
    const rows: Row[] = opts.fromApi
      ? await loadRowsFromApi()
      : await prisma.costCenter.findMany({ orderBy: { costCenter: 'asc' } });
    rows.sort((a, b) => a.costCenter.localeCompare(b.costCenter));

    const person = inferPerson(rows, opts.card, opts.unit, opts.name);
    const supervisor: HierarchyPerson = { unit: person.unit, card: person.card };

    const dbOnline = await fromDb(() => prisma.$queryRaw`SELECT 1`.then(() => true), false);
    const existing = dbOnline
      ? await prisma.supervisorCostCenter.findMany({
          where: { unit: person.unit, cardNumber: person.card },
          select: { id: true, costCenter: { select: { costCenter: true } } },
        })
      : [];
    const assignedBefore = new Set(existing.map((entry) => entry.costCenter.costCenter));

    if (opts.scope === 'list') {
      const missing = opts.costCenters.filter((code) => !rows.some((row) => row.costCenter === code));
      if (missing.length) throw new Error(`Centros de custo não encontrados: ${missing.join(', ')}`);
    }

    const targetCodes = new Set(
      opts.scope === 'remove'
        ? []
        : rows
            .filter((row) => opts.scope === 'all' || opts.costCenters.includes(row.costCenter))
            .map((row) => row.costCenter),
    );
    const assignedAfter =
      opts.scope === 'remove' ? new Set<string>() : new Set([...assignedBefore, ...targetCodes]);
    const toAdd = rows.filter((row) => targetCodes.has(row.costCenter) && !assignedBefore.has(row.costCenter));

    const linksBefore = leadersOf(rows, assignedBefore, supervisor);
    const linksAfter = leadersOf(rows, assignedAfter, supervisor);
    const beforeKeys = new Set(linksBefore.map(linkKey));

    const users = dbOnline
      ? await prisma.user.findMany({
          where: {
            OR: [
              { unit: person.unit, cardNumber: person.card },
              ...linksAfter.flatMap((l) => (l.leaderUnit ? [{ unit: l.leaderUnit, cardNumber: l.leaderCard }] : [])),
            ],
          },
          select: { id: true, name: true, unit: true, cardNumber: true, role: true, active: true, production: true },
        })
      : null;
    const userOf = (unit: HierarchyUnit | null, card: string) =>
      users?.find((user) => user.unit === unit && user.cardNumber === card);
    const me = userOf(person.unit, person.card);
    const willPromote =
      !!me && me.active && !me.production && (me.role === UserRole.USER || me.role === UserRole.LEADER);

    const md: string[] = [];
    md.push(`# Supervisor: ${me?.name ?? person.name ?? '?'} (${person.unit}-${person.card})`, '');
    if (!person.name) {
      md.push(`> ⚠️ ${person.unit}-${person.card} não aparece em nenhum centro de custo. Confira se é a pessoa certa.`, '');
    }
    md.push(
      `Modo: **${opts.apply ? 'APLICADO' : 'simulação (nada gravado)'}** · fonte: ${opts.fromApi ? 'API base' : 'banco'} · ${
        opts.scope === 'all' ? 'todos os centros de custo' : opts.scope === 'remove' ? 'remover todos os vínculos dele' : opts.costCenters.join(', ')
      }`,
      '',
      '**Só muda dados dele:** linhas dele em `supervisor_cost_centers` e, se preciso, a role dele. Os supervisores da API base não perdem nenhum líder e o sync diário não desfaz.',
      '',
      `- Centros de custo vinculados a ele: **${assignedBefore.size} → ${assignedAfter.size}** (${toAdd.length} a adicionar${opts.scope === 'remove' ? `, ${existing.length} a remover` : ''})`,
      `- Líderes que ele vê: **${linksBefore.length} → ${linksAfter.length}**`,
      `- Usuário no Kairo: ${
        users === null
          ? 'não conferido (banco indisponível)'
          : me
            ? `${me.name}, role ${me.role}${willPromote ? ' → SUPERVISOR' : me.role === UserRole.SUPERVISOR ? '' : ' (não será promovido)'}`
            : '**não existe**: sem usuário ele não consegue entrar para ver os líderes'
      }`,
      '',
    );

    md.push(`## Líderes que ${person.name ?? 'ele'} vai ver (${linksAfter.length})`, '');
    md.push('| Líder | Crachá | Turnos | Centros de custo | No Kairo | Novo? |', '|---|---|---|---|---|---|');
    for (const link of linksAfter) {
      const user = link.leaderUnit ? userOf(link.leaderUnit, link.leaderCard) : undefined;
      md.push(
        `| ${link.leaderName ?? '?'} | ${link.leaderUnit ?? '?'}-${link.leaderCard} | ${link.shifts.map((s) => (s === 'DAY' ? 'Dia' : 'Noite')).join(', ')} | ${link.costCenters.length}: ${link.costCenters.map((cc) => `${cc.costCenter} ${cc.description}`).join('; ')} | ${users === null ? '?' : user ? `sim (${user.role}${user.active ? '' : ', inativo'})` : 'não'} | ${beforeKeys.has(linkKey(link)) ? '' : 'novo'} |`,
      );
    }
    md.push('');

    const report = md.join('\n');
    if (opts.out) writeFileSync(opts.out, report, 'utf8');
    console.log(report);

    if (!opts.apply) {
      console.log('\n[set-supervisor] Simulação: nada foi gravado. Rode de novo com --apply para gravar.');
      return;
    }

    // The same badge exists in both units for different people: only write for the
    // exact Kairo account (unit + badge) the caller named.
    if (opts.scope !== 'remove' && !me) {
      throw new Error(
        `Nenhum usuário no Kairo com ${person.unit}-${person.card}; nada foi gravado. Confira --unit e --card.`,
      );
    }

    await prisma.$transaction(async (tx) => {
      if (opts.scope === 'remove') {
        await tx.supervisorCostCenter.deleteMany({ where: { unit: person.unit, cardNumber: person.card } });
        return;
      }

      await tx.supervisorCostCenter.createMany({
        data: toAdd.map((row) => ({ unit: person.unit, cardNumber: person.card, costCenterId: row.id! })),
        skipDuplicates: true,
      });
      // Same rule as the sync: only active, non-production USER/LEADER accounts are promoted.
      await new HierarchyRepository(tx as unknown as PrismaClient).promoteSupervisors([supervisor]);
    });

    console.log(
      opts.scope === 'remove'
        ? `\n[set-supervisor] Removidos ${existing.length} vínculo(s). A role dele não foi alterada.`
        : `\n[set-supervisor] Gravado: ${toAdd.length} centro(s) de custo vinculados${willPromote ? ', role → SUPERVISOR' : ''}.`,
    );
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error) => {
  console.error('[set-supervisor]', error instanceof Error ? error.message : error);
  process.exit(1);
});
