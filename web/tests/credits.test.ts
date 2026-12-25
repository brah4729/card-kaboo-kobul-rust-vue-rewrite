import { createApp } from 'vue';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import JoinScreen from '@/components/JoinScreen.vue';

describe('the credits on the start screen', () => {
  const root = document.createElement('div');
  let app: ReturnType<typeof createApp>;

  beforeEach(() => {
    app = createApp(JoinScreen, { notice: null });
    app.mount(root);
  });
  afterEach(() => app.unmount());

  const link = (href: string) => root.querySelector<HTMLAnchorElement>(`a[href="${href}"]`);

  it('links to the source of this game', () => {
    expect(link('https://github.com/brah4729/card-kaboo-kobul-rust-vue-rewrite')?.textContent).toContain('GitHub');
  });

  it('credits the project and the author it was inspired by', () => {
    expect(root.textContent).toContain('Inspired by');
    expect(link('https://github.com/Evan52436/card-kaboo-kobul')?.textContent).toContain('Evan52436');
  });
});
