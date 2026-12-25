// sim.help: the Help panel (the usage guide) and the API's own reference.
import { closeHelp, helpBack, helpContext, helpHistory, helpOpen, helpTopic, openHelp, searchHelp, searchTopics, showTopic } from '../help/panel.js';
import { TOPICS, topicFor, topicText } from '../help/content.js';
import { REG } from './core.js';
import { def, fail } from './core.js';
import { entryJSON } from './describe.js';

const H = (name, meta, fn) => def('help', name, meta, fn);
const ids = () => TOPICS.map(t => t.id);
H('topics', {
  summary: 'The Help topics: id, title, the modes whose Help opens on it, a summary.',
  params: [], returns: '[{ id, title, modes, summary }]', example: 'sim.help.topics().map(t => t.id)',
}, () => TOPICS.map(t => ({ id: t.id, title: t.title, modes: t.modes.slice(), summary: t.summary })));
H('topic', {
  summary: 'One Help topic as plain text (Vietnamese; command names in English as on the buttons).',
  params: [{ name: 'id', type: 'string', required: true, desc: 'Topic id from sim.help.topics()' }],
  returns: '{ id, title, text }', example: "sim.help.topic('mates').text",
}, id => { const t = TOPICS.find(x => x.id === id); if (!t) fail('NOT_FOUND', `sim.help.topic: no topic ${id}. Topics: ${ids().join(', ')}`); return { id, title: t.title, text: topicText(t) }; });
H('open', {
  summary: 'Open the Help panel on a topic (F1, the ? button). Without a topic it opens on the topic of the current environment (Layout, Assembly, Library, Part, sketch).',
  params: [{ name: 'topic', type: 'string', desc: 'Topic id' }], returns: '{ open, topic }', example: "sim.help.open('keys')",
}, topic => {
  if (topic && !ids().includes(topic)) fail('NOT_FOUND', `sim.help.open: no topic ${topic}. Topics: ${ids().join(', ')}`);
  if (helpOpen() && topic) showTopic(topic); else openHelp(topic);
  return { open: helpOpen(), topic: helpTopic() };
});
H('close', {
  summary: 'Close the Help panel (Esc).', params: [], returns: 'boolean: whether it was open', example: 'sim.help.close()',
}, () => closeHelp());
H('state', {
  summary: 'Whether the Help panel is open, on which topic, the topic F1 would open now, and the topics Back and Forward go to (most recent last).',
  params: [], returns: '{ open, topic, contextTopic, back: [ids], forward: [ids] }', example: 'sim.help.state()',
}, () => ({ open: helpOpen(), topic: helpTopic(), contextTopic: topicFor(helpContext()), ...(h => ({ back: h.back, forward: h.forward }))(helpHistory()) }));
for (const fwd of [false, true]) H(fwd ? 'forward' : 'back', {
  summary: `${fwd ? 'Forward' : 'Back'} in the Help panel (the ${fwd ? '›' : '‹'} button, Alt+${fwd ? '→' : '←'}): the topic shown ${fwd ? 'after' : 'before'} this one, as a browser's ${fwd ? 'Forward' : 'Back'} does.`,
  params: [], returns: '{ moved, topic }', example: `sim.help.open('start'); sim.help.open('keys'); sim.help.${fwd ? 'forward' : 'back'}()`,
}, () => ({ moved: helpBack(fwd), topic: helpTopic() }));
H('search', {
  summary: 'Search the Help (titles and text, every word must appear), best match first. With the panel open, the results show there too.',
  params: [{ name: 'text', type: 'string', required: true }], returns: '[{ id, title, snippet }]', example: "sim.help.search('Hinge')",
}, q => (helpOpen() ? searchHelp(q) : searchTopics(q)).map(({ id, title, snippet }) => ({ id, title, snippet })));
H('api', {
  summary: "The description of one API function, by its full name ('sim.line.add' or 'line.add'), as sim.describe() lists it.",
  params: [{ name: 'name', type: 'string', required: true }], returns: '{ name, namespace, summary, modes, params, returns, async, example }', example: "sim.help.api('sim.mates.add')",
}, name => {
  const n = name.replace(/^sim\./, ''), e = REG.find(x => `${x.ns}.${x.name}` === n || (x.ns === '' && x.name === n));
  if (!e) fail('NOT_FOUND', `sim.help.api: no function ${name}. sim.describe() lists them all.`);
  return entryJSON(e);
});
