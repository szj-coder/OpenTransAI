export default class NoSkipReporter {
  onBegin(_config, suite) { this.suite = suite; }
  onEnd() {
    const tests = this.suite.allTests();
    if (!tests.length || tests.some(test => test.expectedStatus === 'skipped' || test.results.some(result => result.status === 'skipped'))) return { status: 'failed' };
  }
}
