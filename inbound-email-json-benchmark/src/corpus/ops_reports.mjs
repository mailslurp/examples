// Ten operations reports from warehouses, stores and plants. Each table puts the current period
// next to previous periods, targets or year-to-date figures; two reports attach the table as CSV.
import { date, htmlDoc, table, textTable, stripHtml, esc } from './fmt.mjs';

const wrap = (inner) => htmlDoc(`<div style="max-width:680px;padding:20px">${inner}</div>`);
const csv = (rows) => rows.map((r) => r.join(',')).join('\n') + '\n';

export const opsReports = [
  {
    id: 'ops-01',
    note: 'Weekly table with this week and last week side by side; downtime written in hours and minutes.',
    expected: { site_name: 'Riverside DC', report_date: '2026-03-14', orders_shipped: 4812, orders_pending: 233, on_time_rate_percent: 96.4, incidents: 1, staff_on_shift: 42, downtime_minutes: 75, top_issue_category: 'equipment' },
    render(e) {
      const html = wrap(`<p>Hi all, here is the weekly summary for ${e.site_name}, week ending ${date(e.report_date, 'long')}.</p>
${table([['Metric', 'This week', 'Last week'], ['Orders shipped', '4,812', '4,550'], ['Orders pending at close', '233', '190'], ['On-time dispatch', '96.4%', '97.1%'], ['Incidents', '1', '0'], ['Staff', '42', '40'], ['Downtime', '1 h 15 min', '20 min']], { align: ['left', 'right', 'right'] })}
<p>Main issue: conveyor 3 jammed twice on Tuesday. Maintenance replaced the drive belt.</p><p>Thanks,<br>Graham Fisher<br>Site Manager</p>`);
      return { subject: `Weekly ops summary - ${e.site_name} - w/e ${date(e.report_date, 'short')}`, from: 'Graham Fisher <graham.fisher@northwind-supply.example>', text: stripHtml(html), html, attachments: [] };
    },
  },
  {
    id: 'ops-02',
    note: 'Night-shift handoff in plain text; on-time rate given as a fraction; no downtime.',
    expected: { site_name: 'Northgate Fulfilment Centre', report_date: '2026-03-16', orders_shipped: 1206, orders_pending: 88, on_time_rate_percent: 98.2, incidents: 0, staff_on_shift: 19, downtime_minutes: 0, top_issue_category: 'staffing' },
    render(e) {
      const t = textTable([['Measure', 'Night shift'], ['Orders shipped', '1,206'], ['Orders pending', '88'], ['On-time rate', '0.982'], ['Staff on shift', '19'], ['Downtime', 'none']]);
      const text = `SHIFT HANDOFF - ${e.site_name.toUpperCase()}\n${date(e.report_date, 'weekday_short')}, night shift\n\n${t}\n\nNo incidents.\nIssue: two call-outs on the pick line, covered with overtime.\n\n- Kezia (night lead)`;
      return { subject: `Night shift handoff ${date(e.report_date, 'short')}`, from: 'Kezia Morgan <kezia.morgan@northwind-supply.example>', text, html: htmlDoc(`<pre style="font-family:Menlo,Consolas,monospace;padding:20px">${esc(text)}</pre>`), attachments: [] };
    },
  },
  {
    id: 'ops-03',
    note: 'Store daily report: half an hour of downtime written in hours, two incidents listed in prose.',
    expected: { site_name: 'Harbour Street Store #12', report_date: '2026-03-17', orders_shipped: 312, orders_pending: 41, on_time_rate_percent: 92.0, incidents: 2, staff_on_shift: 11, downtime_minutes: 30, top_issue_category: 'system' },
    render(e) {
      const html = wrap(`<p><b>${e.site_name} - daily report ${date(e.report_date, 'dmy_slash')}</b></p>
${table([['Online orders', 'Value'], ['Dispatched', '312'], ['Awaiting pick', '41'], ['On time', '92.0%'], ['Team on shift', '11'], ['Till/POS downtime', '0.5 hours']], { align: ['left', 'right'] })}
<p>Incidents: 2 (customer slip near entrance, no injury; damaged pallet in receiving).</p>
<p>Biggest problem today was the POS outage at lunch, which also held up click and collect.</p><p>Ruth</p>`);
      return { subject: `Store 12 daily ${date(e.report_date, 'dmy_slash')}`, from: 'Ruth Adeyemi <store12@northwind-supply.example>', text: stripHtml(html), html, attachments: [] };
    },
  },
  {
    id: 'ops-04',
    note: 'The KPI table is a CSV attachment with last week, this week and target columns.',
    expected: { site_name: 'Eastfield Warehouse', report_date: '2026-03-22', orders_shipped: 9488, orders_pending: 365, on_time_rate_percent: 95.6, incidents: 2, staff_on_shift: 64, downtime_minutes: 95, top_issue_category: 'carrier' },
    render(e) {
      const text = `Hi team,\n\n${e.site_name} weekly KPI export attached (week 12, ending ${date(e.report_date, 'long')}).\n\nMain issue this week: carrier collection delays. Meridian Express missed two afternoon pickups.\n\nOwen`;
      const data = csv([['metric', 'week_11', 'week_12', 'target'], ['orders_shipped', '9120', '9488', '9000'], ['orders_pending', '410', '365', ''], ['on_time_pct', '94.8', '95.6', '97.0'], ['incidents', '3', '2', '0'], ['headcount', '61', '64', ''], ['downtime_min', '140', '95', '60']]);
      return { subject: `${e.site_name} KPIs week 12`, from: 'Owen Price <owen.price@northwind-supply.example>', text, html: htmlDoc(`<div style="padding:20px">${esc(text).replace(/\n/g, '<br>')}</div>`), attachments: [{ filename: 'eastfield_kpis_w12.csv', contentType: 'text/csv', content: Buffer.from(data) }] };
    },
  },
  {
    id: 'ops-05',
    note: 'Daily summary with month-to-date and year-to-date columns next to today.',
    expected: { site_name: 'Kingsway Micro-fulfilment', report_date: '2026-03-18', orders_shipped: 642, orders_pending: 17, on_time_rate_percent: 99.1, incidents: 0, staff_on_shift: 8, downtime_minutes: 12, top_issue_category: 'inventory' },
    render(e) {
      const html = wrap(`<p><b>${e.site_name}</b> - daily summary ${e.report_date}</p>
${table([['Metric', 'Today', 'Month to date', 'Year to date'], ['Orders shipped', '642', '11,204', '37,880'], ['Pending at close', '17', '-', '-'], ['On-time %', '99.1', '98.7', '98.4'], ['Incidents', '0', '1', '3'], ['Staff', '8', '-', '-'], ['Downtime (min)', '12', '64', '210']], { align: ['left', 'right', 'right', 'right'] })}
<p>Stockouts on 3 fast-moving SKUs slowed picking this afternoon; replenishment arrives tomorrow.</p>`);
      return { subject: `Kingsway daily ${e.report_date}`, from: 'Kingsway Ops <kingsway-ops@northwind-supply.example>', text: stripHtml(html), html, attachments: [] };
    },
  },
  {
    id: 'ops-06',
    note: 'Narrative report with figures in sentences, a target, and downtime given as about three hours.',
    expected: { site_name: 'Southport Cold Store', report_date: '2026-03-21', orders_shipped: 2140, orders_pending: 57, on_time_rate_percent: 91.5, incidents: 2, staff_on_shift: 23, downtime_minutes: 180, top_issue_category: 'equipment' },
    render(e) {
      const text = `Hi Dana,\n\nQuick note on ${e.site_name} for the week ending ${date(e.report_date, 'weekday_long')}.\n\nWe shipped 2,140 orders this week against a target of 2,300, and 57 were still waiting at close on Saturday. On-time dispatch was 91.5%. There were two incidents, both forklift near-misses in the chiller, and both have been reviewed.\n\nWe had 23 staff across the shifts. The freezer door fault took dock 2 offline for about 3 hours on Wednesday, which is most of the shortfall.\n\nCheers,\nLiam`;
      return { subject: 'Southport cold store - week wrap', from: 'Liam Doherty <liam.doherty@northwind-supply.example>', text, html: htmlDoc(`<div style="padding:20px">${esc(text).replace(/\n/g, '<br>')}</div>`), attachments: [] };
    },
  },
  {
    id: 'ops-07',
    note: 'Monthly report with last month and target columns; pending orders and staff are not reported.',
    expected: { site_name: 'Airport Road Depot', report_date: '2026-02-28', orders_shipped: 18420, orders_pending: null, on_time_rate_percent: 93.7, incidents: 4, staff_on_shift: null, downtime_minutes: 390, top_issue_category: 'weather' },
    render(e) {
      const html = wrap(`<p><b>${e.site_name} - February 2026 report</b></p>
${table([['Metric', 'February', 'January', 'Target'], ['Orders shipped', '18,420', '17,905', '18,000'], ['On-time dispatch', '93.7%', '95.2%', '97.0%'], ['Incidents', '4', '2', '0'], ['Downtime', '6.5 hrs', '2 hrs', '< 3 hrs']], { align: ['left', 'right', 'right', 'right'] })}
<p>Snow closed the yard on 9 and 10 February, which explains the downtime and most of the late dispatches.</p><p>Report period: 1-28 February 2026.</p>`);
      return { subject: 'Airport Road Depot - February report', from: 'Airport Road Depot <airportroad@northwind-supply.example>', text: stripHtml(html), html, attachments: [] };
    },
  },
  {
    id: 'ops-08',
    note: 'A correction at the top overrides the shipped figure in the table below it.',
    expected: { site_name: 'Westlake Returns Centre', report_date: '2026-03-21', orders_shipped: 3315, orders_pending: 120, on_time_rate_percent: 97.8, incidents: 0, staff_on_shift: 27, downtime_minutes: 20, top_issue_category: 'system' },
    render(e) {
      const html = wrap(`<p><b>Correction:</b> orders shipped for the week was 3,315, not 3,351 as shown in the table below. Everything else is unchanged.</p>
<p>${e.site_name} weekly report, week ending ${e.report_date}</p>
${table([['Metric', 'Week'], ['Orders shipped', '3,351'], ['Orders pending', '120'], ['On-time rate', '97.8%'], ['Incidents', '0'], ['Staff', '27'], ['Downtime', '20 min']], { align: ['left', 'right'] })}
<p>Issue of the week: the warehouse management system slowed down during Thursday's update.</p>`);
      return { subject: 'RE: Westlake weekly report (corrected)', from: 'Westlake Returns <westlake@northwind-supply.example>', text: stripHtml(html), html, attachments: [] };
    },
  },
  {
    id: 'ops-09',
    note: 'One row per day plus a week total row; the answer is the total row, and pending is end of week.',
    expected: { site_name: 'Millbrook Bakery Plant', report_date: '2026-03-22', orders_shipped: 1904, orders_pending: 36, on_time_rate_percent: 97.2, incidents: 1, staff_on_shift: null, downtime_minutes: 45, top_issue_category: 'staffing' },
    render(e) {
      const html = wrap(`<p>${e.site_name} dispatch report, week 12 (Monday 16 to Sunday ${date(e.report_date, 'long')})</p>
${table([['Day', 'Shipped', 'Pending (end of day)', 'On-time %', 'Incidents', 'Downtime (min)'], ['Mon', '268', '41', '96.3', '0', '0'], ['Tue', '281', '38', '97.5', '1', '30'], ['Wed', '275', '44', '97.1', '0', '0'], ['Thu', '290', '35', '98.0', '0', '15'], ['Fri', '312', '40', '97.4', '0', '0'], ['Sat', '262', '33', '96.9', '0', '0'], ['Sun', '216', '36', '97.2', '0', '0'], ['<b>Week total</b>', '<b>1,904</b>', '<b>36</b>', '<b>97.2</b>', '<b>1</b>', '<b>45</b>']], { align: ['left', 'right', 'right', 'right', 'right', 'right'] })}
<p>We were short two packers on Tuesday and Wednesday; agency cover is booked for next week.</p>`);
      return { subject: 'Millbrook dispatch week 12', from: 'Millbrook Plant <millbrook@northwind-supply.example>', text: stripHtml(html), html, attachments: [] };
    },
  },
  {
    id: 'ops-10',
    note: 'Summary in the body with an hourly CSV attached as a distractor; no issues reported.',
    expected: { site_name: 'Hillcrest DC', report_date: '2026-03-24', orders_shipped: 2876, orders_pending: 140, on_time_rate_percent: 95.0, incidents: 0, staff_on_shift: 37, downtime_minutes: 0, top_issue_category: 'none' },
    render(e) {
      const html = wrap(`<p><b>${e.site_name} - daily ops, ${date(e.report_date, 'long')}</b></p>
${table([['Metric', 'Today'], ['Orders shipped', '2,876'], ['Pending', '140'], ['On-time', '95.0%'], ['Incidents', '0'], ['Staff', '37'], ['Downtime', '0 min']], { align: ['left', 'right'] })}
<p>No significant issues today. Hourly throughput is attached.</p>`);
      const hours = [['hour', 'orders_shipped', 'pick_rate_per_hour']];
      const perHour = [148, 201, 226, 240, 251, 233, 198, 210, 236, 244, 229, 198, 262];
      perHour.forEach((n, i) => hours.push([`${String(6 + i).padStart(2, '0')}:00`, String(n), String(Math.round(n * 1.4))]));
      return { subject: `Hillcrest daily ops ${e.report_date}`, from: 'Hillcrest DC <hillcrest@northwind-supply.example>', text: stripHtml(html), html, attachments: [{ filename: 'hillcrest_hourly_2026-03-24.csv', contentType: 'text/csv', content: Buffer.from(csv(hours)) }] };
    },
  },
];
