import {describe,it,expect} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {AppShell} from '../components/AppShell';
describe('authenticated workspace',()=>{it('shows the app tools without public acquisition controls',()=>{const html=renderToStaticMarkup(<AppShell><h1>Меню</h1></AppShell>);expect(html).toContain('href="/app/shopping"');expect(html).toContain('href="/app/recipes"');expect(html).toContain('href="/app/preferences"');expect(html).toContain('action="/app/sign-out"');for(const text of ['/app/login','/app/signup','#features','#pricing','#download','/app/cards','/broshuri','Спести'])expect(html).not.toContain(text);});});
