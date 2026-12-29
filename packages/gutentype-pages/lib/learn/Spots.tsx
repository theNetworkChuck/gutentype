import { spotId, type VerseIndex, type WeakSpot } from "@gutentype/engine";
import { Heading, Sym } from "@gutentype/ink";
import { type ReactNode } from "react";
import { Link } from "react-router";
import * as styles from "./Engine.module.less";
import {
  closingAverages,
  dayName,
  inSentence,
  percent,
  wpm,
} from "./progress.ts";
import { hasLesson, lessonAddress } from "./spot-lesson.ts";

/** The closed spots listed: the latest ones, with how many there are beside the heading. */
const closedShown = 10;

/** Every weak spot, then and now (ISC-159): the open ones with a lesson each, then the ones that closed. */
export function Spots({
  list,
  index,
}: {
  readonly list: readonly WeakSpot[];
  readonly index: VerseIndex | null;
}): ReactNode {
  const open = list.filter(({ closed }) => !closed);
  const closed = list
    .filter(({ closed }) => closed)
    .sort((a, b) => (b.closedAt ?? 0) - (a.closedAt ?? 0));
  const closing = closingAverages(open);
  return (
    <>
      <Heading label={open.length > 0 ? `${open.length} open` : undefined}>
        Weak spots
      </Heading>
      {list.length === 0 && (
        <p className="gt-lead" data-gt="no-spots">
          No weak spots named yet. One bad verse is not a weak spot: a letter, a
          word or a pattern is named only after you have typed it many times in
          Read.
        </p>
      )}
      {list.length > 0 && open.length === 0 && (
        <p className="gt-lead" data-gt="no-open-spots">
          None open. Every weak spot named so far has reached your own average.
        </p>
      )}
      {open.length > 0 && (
        <SpotTable name="Open weak spot" id="weak-spots">
          <tbody>
            {open.map((spot) => (
              <SpotRow key={spotId(spot.spot)} spot={spot}>
                {hasLesson(index, spot) && (
                  <Link className="gt-btn" to={lessonAddress(spot.spot)}>
                    Practice
                    <span className="gt-sr">: {inSentence(spot.name)}</span>
                  </Link>
                )}
              </SpotRow>
            ))}
          </tbody>
          {closing.length > 0 && (
            <tfoot>
              {closing.map(({ name, speed, missed }) => (
                <tr key={name}>
                  <th scope="row">{name} at your own average</th>
                  <td data-of="Words a minute">{speed}</td>
                  <td data-of="Missed">{missed}%</td>
                  <td />
                </tr>
              ))}
            </tfoot>
          )}
        </SpotTable>
      )}
      {closed.length > 0 && (
        <>
          <Heading small={true} label={`${closed.length} closed`}>
            Closed
          </Heading>
          <SpotTable name="Closed weak spot" id="closed-spots">
            <tbody>
              {closed.slice(0, closedShown).map((spot) => (
                <SpotRow key={spotId(spot.spot)} spot={spot}>
                  <span className={styles.shut}>
                    <Sym name="tick" />
                    Closed
                    {spot.closedAt != null &&
                      ` ${dayName(new Date(spot.closedAt))}`}
                  </span>
                </SpotRow>
              ))}
            </tbody>
          </SpotTable>
        </>
      )}
    </>
  );
}

function SpotTable({
  name,
  id,
  children,
}: {
  readonly name: string;
  readonly id: string;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <table className={styles.spots} data-gt={id}>
      <thead>
        <tr>
          <th scope="col">
            <span className="gt-sr">{name}</span>
          </th>
          <th scope="col">Words a minute</th>
          <th scope="col">Missed</th>
          <td />
        </tr>
      </thead>
      {children}
    </table>
  );
}

function SpotRow({
  spot: { spot, name, then, now, closed, closedAt },
  children,
}: {
  readonly spot: WeakSpot;
  readonly children: ReactNode;
}): ReactNode {
  return (
    <tr data-spot={spotId(spot)}>
      <th scope="row">
        {name}
        {!closed && closedAt != null && (
          <span className="gt-tag gt-tag--quiet">Back on the list</span>
        )}
      </th>
      <td data-of="Words a minute">
        <ThenNow then={wpm(then.speed)} now={wpm(now.speed)} />
      </td>
      <td data-of="Missed">
        <ThenNow
          then={percent(then.missRate)}
          now={percent(now.missRate)}
          unit="%"
        />
      </td>
      <td>{children}</td>
    </tr>
  );
}

function ThenNow({
  then,
  now,
  unit = "",
}: {
  readonly then: number;
  readonly now: number;
  readonly unit?: string;
}): ReactNode {
  return (
    <span className={styles.thenNow}>
      <span className="gt-sr">then </span>
      {then}
      {unit}
      <Sym name="right" />
      <span className="gt-sr"> now </span>
      <b>
        {now}
        {unit}
      </b>
    </span>
  );
}
