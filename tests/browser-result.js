// Machine-readable fixture output, separate from production extension code.
const output = document.querySelector('#results'), uncaught = [];
addEventListener('error', event => uncaught.push(event.message));
addEventListener('unhandledrejection', event => uncaught.push(String(event.reason)));
const update = () => {
  const lines = (output.textContent || '').split('\n');
  const passed = lines.filter(line => line.startsWith('PASS ')).length;
  const failures = lines.filter(line => line.startsWith('FAIL '));
  globalThis.__OpenTransAITestResult = { complete: output.dataset.complete === 'true', total: passed + failures.length, passed, failures, uncaught: [...uncaught] };
};
new MutationObserver(update).observe(output, { childList: true, subtree: true, attributes: true });
update();
