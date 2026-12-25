'use strict';
// Made-up agents for trying the page out and for screenshots. Contains no real data.

const { estimate } = require('./estimate');
const { withHelpers } = require('./snapshot');

const MIN = 60e3;
const past = [0.4, 0.8, 1, 1.5, 2, 2.5, 3, 4, 5, 5.5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 17, 19, 22, 26, 31, 38, 47, 60]
  .map((m) => ({ ms: m * MIN, plan: [] }));

function demo(started) {
  return () => {
    const now = Date.now(), run = now - started;
    const steps = (texts, done) => texts.map((text, i) => ({ text, status: i < done ? 'completed' : i === done ? 'in_progress' : 'pending' }));
    const cycle = (list, every = 7000) => list[Math.floor(run / every) % list.length];
    const agent = (id, state, minsAgo, o) => {
      const startedAt = started - minsAgo * MIN;
      const elapsed = (o.endedAgo != null ? started - o.endedAgo * MIN : now) - startedAt;
      const own = state === 'working' ? estimate(past, elapsed, false) : null;
      return {
        id, state, startedAt, elapsed, endedAt: o.endedAgo != null ? started - o.endedAgo * MIN : null,
        now: null, quietFor: null, plan: null, helpers: [], activity: [], project: '', ask: '',
        estimate: own && withHelpers(own, o.helpers || []), folder: o.project, ...o,
      };
    };
    const ago = (list) => list.map((words, i) => ({ words, at: now - (i * 48 + 6) * 1000 }));
    return {
      now, ready: true, agents: [
        agent('d1', 'needs-you', 6, {
          title: 'Plan the spring newsletter', waitingSince: started - 2 * MIN, project: 'Newsletter', now: 'Waiting for your answer to a question',
          ask: 'Draft the spring newsletter using last year’s as a guide',
          plan: steps(['Read last year’s newsletter', 'Pick this year’s stories', 'Write the draft'], 1),
          activity: ago(['Waiting for your answer to a question', 'Reading spring-newsletter.docx']),
        }),
        agent('d2', 'working', 7, {
          title: 'Add online booking to the bakery website', project: 'Bakery website',
          ask: 'Let customers book a cake tasting from the website',
          now: cycle(['Making changes to booking.html', 'Running tests to check the work', 'Thinking about what to do next']),
          plan: steps(['Look at how the site is built', 'Design the booking form', 'Build the booking form', 'Send confirmation emails', 'Test it on a phone'], 2),
          activity: ago(['Making changes to booking.html', 'Reading a page on developer.mozilla.org', 'Writing calendar.js', 'Asking a helper to: Check how the form looks on small screens', 'Looking through files']),
          helpers: [
            agent('h1', 'done', 5, { title: 'Find a calendar that works offline', endedAgo: 2 }),
            agent('h2', 'working', 2, { title: 'Check how the form looks on small screens', now: 'Using a web browser' }),
          ],
        }),
        agent('d3', 'working', 1.5, {
          title: 'Sort 2026 receipts by month', project: 'Accounts', ask: 'Sort these receipts into monthly folders and total each one',
          now: cycle(['Reading receipt-0412.pdf', 'Reading receipt-0413.pdf', 'Writing totals.csv'], 4000),
          activity: ago(['Reading receipt-0412.pdf', 'Reading receipt-0411.pdf', 'Looking through files']),
        }),
        agent('d4', 'done', 31, { title: 'Fix the broken contact form', project: 'Bakery website', ask: 'The contact form does nothing when I press send', endedAgo: 22 }),
        agent('d5', 'done', 64, { title: 'Compare three email providers', project: 'Newsletter', ask: 'Which email provider suits a list of 2,000 people?', endedAgo: 52 }),
      ],
    };
  };
}

module.exports = { demo };
