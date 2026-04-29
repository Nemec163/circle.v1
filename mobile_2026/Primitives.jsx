// Circle 2026 — shared primitives: Icon, buttons, status bar, nav chrome
// Global scope, no ES imports

const { useState, useEffect, useRef, useCallback, useMemo, Fragment } = React;

// --------------------------------------------------------------------
// Icon — Material Symbols Rounded
// --------------------------------------------------------------------
function Icon({ name, fill = false, weight, size, style, className = '' }) {
  const cls = ['msr'];
  if (fill) cls.push('is-fill');
  if (weight === 'light') cls.push('is-light');
  if (weight === 'bold') cls.push('is-bold');
  if (className) cls.push(className);
  return (
    <span className={cls.join(' ')} style={{ fontSize: size, ...style }}>
      {name}
    </span>
  );
}

// --------------------------------------------------------------------
// Dynamic Island + Status bar
// --------------------------------------------------------------------
function StatusBar() {
  const [time, setTime] = useState(() => formatTime(new Date()));
  useEffect(() => {
    const id = setInterval(() => setTime(formatTime(new Date())), 10000);
    return () => clearInterval(id);
  }, []);
  return (
    <>
      <div className="island" />
      <div className="status-bar">
        <span className="status-bar__time">{time}</span>
        <div className="status-bar__right">
          <svg width="18" height="11" viewBox="0 0 18 11" fill="none">
            <rect
              x="0.5"
              y="4.5"
              width="3"
              height="6"
              rx="1"
              fill="currentColor"
            />
            <rect
              x="5"
              y="2.5"
              width="3"
              height="8"
              rx="1"
              fill="currentColor"
            />
            <rect
              x="9.5"
              y="0.5"
              width="3"
              height="10"
              rx="1"
              fill="currentColor"
            />
            <rect
              x="14"
              y="0.5"
              width="3"
              height="10"
              rx="1"
              fill="currentColor"
              opacity="0.3"
            />
          </svg>
          <svg width="17" height="12" viewBox="0 0 17 12" fill="none">
            <path
              d="M8.5 10.5c.69 0 1.25-.56 1.25-1.25S9.19 8 8.5 8s-1.25.56-1.25 1.25S7.81 10.5 8.5 10.5zM5.14 7.29c.9-.75 2.06-1.2 3.36-1.2s2.46.45 3.36 1.2L13 6.14c-1.22-1.03-2.79-1.64-4.5-1.64S5.22 5.11 4 6.14l1.14 1.15zM2 4.14C3.73 2.6 6 1.66 8.5 1.66S13.27 2.6 15 4.14L16.14 3C14.12 1.16 11.44 0 8.5 0S2.88 1.16.86 3L2 4.14z"
              fill="currentColor"
            />
          </svg>
          <svg width="26" height="12" viewBox="0 0 26 12" fill="none">
            <rect
              x="0.5"
              y="0.5"
              width="22"
              height="11"
              rx="3"
              stroke="currentColor"
              opacity="0.4"
              fill="none"
            />
            <rect
              x="2"
              y="2"
              width="16"
              height="8"
              rx="1.5"
              fill="currentColor"
            />
            <rect
              x="23"
              y="4"
              width="1.5"
              height="4"
              rx="0.5"
              fill="currentColor"
              opacity="0.4"
            />
          </svg>
        </div>
      </div>
    </>
  );
}

function formatTime(d) {
  let h = d.getHours();
  const m = d.getMinutes().toString().padStart(2, '0');
  return `${h}:${m}`;
}

// --------------------------------------------------------------------
// Top nav
// --------------------------------------------------------------------
function TopNav({ left, title, right, wordmark }) {
  return (
    <div className="topnav">
      <div
        style={{
          minWidth: 36,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-start',
        }}
      >
        {left}
      </div>
      <div style={{ flex: 1, textAlign: 'center' }}>
        {wordmark ? (
          <span className="topnav__wordmark">{wordmark}</span>
        ) : (
          <span className="topnav__title">{title}</span>
        )}
      </div>
      <div
        style={{
          minWidth: 36,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'flex-end',
        }}
      >
        {right}
      </div>
    </div>
  );
}

function IconBtn({ name, onClick, fill, style }) {
  return (
    <button className="icon-btn" onClick={onClick} style={style}>
      <Icon name={name} fill={fill} />
    </button>
  );
}

// --------------------------------------------------------------------
// Tab bar — 5 slots
// --------------------------------------------------------------------
function TabBar({ active, onChange }) {
  const items = [
    { key: 'feed', icon: 'home' },
    { key: 'search', icon: 'search' },
    { key: 'record', icon: 'add', center: true },
    { key: 'notifications', icon: 'notifications' },
    { key: 'profile', icon: 'person' },
  ];
  return (
    <div className="tabbar">
      {items.map((it) => {
        if (it.center) {
          return (
            <button
              key={it.key}
              className="tabbar__item tabbar__item--center"
              onClick={() => onChange(it.key)}
            >
              <div className="tabbar__fab">
                <Icon name="add" weight="bold" />
              </div>
            </button>
          );
        }
        const isActive = active === it.key;
        return (
          <button
            key={it.key}
            className={`tabbar__item${isActive ? ' is-active' : ''}`}
            onClick={() => onChange(it.key)}
          >
            <Icon name={it.icon} fill={isActive} />
          </button>
        );
      })}
    </div>
  );
}

// --------------------------------------------------------------------
// Toast
// --------------------------------------------------------------------
function Toast({ message, icon = 'check_circle', visible }) {
  return (
    <div className={`toast${visible ? ' is-visible' : ''}`}>
      <Icon name={icon} fill />
      <span>{message}</span>
    </div>
  );
}

// Simple useHaptic placeholder — scales a ref on tap (visual proxy)
function useHaptic() {
  return useCallback(() => {
    if (navigator.vibrate) {
      try {
        navigator.vibrate(6);
      } catch (_) {}
    }
  }, []);
}

Object.assign(window, {
  Icon,
  StatusBar,
  TopNav,
  IconBtn,
  TabBar,
  Toast,
  useHaptic,
  React,
  useState,
  useEffect,
  useRef,
  useCallback,
  useMemo,
  Fragment,
});
