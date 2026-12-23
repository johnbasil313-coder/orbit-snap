import {it,expect} from 'vitest';
import {createBudget} from '../server/requestBudget';
import {extractChallengeTokenFromUrl as parse, CHALLENGE_WEB_ORIGIN as host} from '../src/game/challenge';

it('isolates callers and resets the minute budget',()=>{
  const allow=createBudget();
  expect(allow('one',1,0)).toBe(true);
  expect(allow('one',1,59999)).toBe(false);
  expect(allow('two',1,59999)).toBe(true);
  expect(allow('one',1,60000)).toBe(true);
});
it('accepts only unambiguous Orbit Snap links',()=>{
  for(const url of ['https://example.org/?challenge=a',host+'/?challenge=a&challenge=b',
    host+'/challenge/a/b','orbitsnap://other/a',host+'/challenge/a?challenge=b',
    'http://orbit-snap-nine.vercel.app/challenge/a']) expect(parse(url)).toBeNull();
  expect(parse(host+'/challenge/a')).toBe('a');
  expect(parse('orbitsnap://challenge/a')).toBe('a');
});
