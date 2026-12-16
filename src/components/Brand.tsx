import { Icon } from './Icon.tsx';

/** App name pill shown top-left on the home screen. */
export function Brand() {
  return (
    <h1 className="brand glass">
      <span className="brand__mark" aria-hidden="true">
        <Icon name="back" size={17} />
      </span>
      <span className="brand__name">
        Trail<span>back</span>
      </span>
    </h1>
  );
}
