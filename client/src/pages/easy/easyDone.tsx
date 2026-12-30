import { Fragment } from 'react';
import { Star } from './easyUi';

/** 일이 끝난 화면의 큰 머리. 다음 카드가 살짝 걸쳐 올라온다 */
export function DoneHead({ lines, sub }: { lines: string[]; sub: string }) {
  return (
    <header className="easy-band -mb-7 px-1.5 pb-14 pt-10 lg:pt-8">
      <Star className="easy-star-on absolute right-7 top-8 h-14 w-14 text-white" />
      <Star className="easy-star-on absolute right-3 top-[88px] h-[26px] w-[26px] text-white" />
      <h1 className="easy-display easy-sign easy-sign-lg pr-20">
        {lines.map((l, i) => (
          <Fragment key={l}>
            {i ? <br /> : null}
            {l}
          </Fragment>
        ))}
      </h1>
      <p className="pt-2 text-fluid-xs font-bold text-easy-navy">{sub}</p>
    </header>
  );
}
