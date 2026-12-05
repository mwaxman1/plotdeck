/**
 * The shallow render walkers in the UI tests call function components directly, with no
 * React renderer. Hooks then have no dispatcher, so they get inert stand-ins: state keeps
 * its initial value, context reads its default, effects never run, memos compute once.
 */
export async function shallowReact(importOriginal: () => Promise<typeof import('react')>) {
  const actual = await importOriginal();
  return {
    ...actual,
    useState: (init: unknown) => [typeof init === 'function' ? (init as () => unknown)() : init, () => {}],
    useContext: (ctx: { _currentValue: unknown }) => ctx._currentValue,
    useEffect: () => {},
    useMemo: (fn: () => unknown) => fn(),
    useCallback: (fn: unknown) => fn,
    useRef: (init: unknown) => ({ current: init }),
  };
}
