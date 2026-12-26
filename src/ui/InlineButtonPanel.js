/**
 * InlineButtonPanel.js — Reusable chunky pixel inline-button UI components
 * for the upgraded Admin Bot Panel (all touch targets >= 44px, 0 radius,
 * 2px black border, hard shadow).
 *
 * Components:
 *   - renderBreadcrumb(parts, backId)
 *   - renderActionButton({ id, label, subLabel, variant, icon, testId, disabled })
 *   - renderButtonGrid(itemsHtml, cols)
 *   - renderStepperRow({ key, label, value, displayValue, min, max, step, defaultValue, unit, hint })
 *   - renderToggleRow({ key, label, value, onLabel, offLabel, hint, readOnly })
 *   - renderOptionRow({ key, label, value, options, hint, readOnly })
 *   - renderReadOnlyRow({ label, value, accent })
 *   - renderConfirmBar({ title, message, confirmLabel, cancelLabel })
 *   - renderListPicker({ items, emptyText })
 */

import { renderPixelIcon } from './PixelIcons.js';

function esc(val) {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function renderBreadcrumb(parts = ['ADMIN'], showBack = true) {
  const crumbs = parts.map((p, i) =>
    i === parts.length - 1
      ? `<span class="ibp-crumb is-current">${esc(p)}</span>`
      : `<span class="ibp-crumb">${esc(p)}</span><span class="ibp-sep">&gt;</span>`
  ).join('');
  return `
    <div class="ibp-breadcrumb-bar">
      ${showBack ? `<button type="button" class="px-btn ibp-back-btn" data-ibp-back="1" data-testid="ibp-back-btn">${renderPixelIcon('back', '#FFFFFF', 12)}<span>BACK</span></button>` : ''}
      <div class="ibp-crumbs">${crumbs}</div>
    </div>
  `;
}

export function renderActionButton({
  id = '',
  action = '',
  payload = '',
  label,
  subLabel = '',
  variant = '',
  icon = '',
  testId = '',
  disabled = false,
}) {
  const cls = ['px-btn', 'ibp-action-btn', variant ? `px-btn--${variant}` : ''].filter(Boolean).join(' ');
  const attrs = [
    id ? `id="${esc(id)}"` : '',
    action ? `data-ibp-action="${esc(action)}"` : '',
    payload !== '' ? `data-ibp-payload="${esc(payload)}"` : '',
    testId ? `data-testid="${esc(testId)}"` : '',
    disabled ? 'disabled' : '',
  ].filter(Boolean).join(' ');

  return `
    <button type="button" class="${cls}" ${attrs}>
      <span class="ibp-action-main">
        ${icon ? renderPixelIcon(icon, variant === 'gold' ? '#0B0E14' : '#FFFFFF', 14) : ''}
        <span>${esc(label)}</span>
      </span>
      ${subLabel ? `<span class="ibp-action-sub">${esc(subLabel)}</span>` : ''}
    </button>
  `;
}

export function renderButtonGrid(buttonsHtml = [], cols = 2) {
  return `<div class="ibp-grid ibp-grid--${cols}">${buttonsHtml.join('')}</div>`;
}

export function renderStepperRow({
  key,
  label,
  value,
  displayValue = null,
  min,
  max,
  step = 1,
  defaultValue = null,
  unit = '',
  hint = '',
  action = 'step',
}) {
  const disp = displayValue !== null ? displayValue : `${value}${unit}`;
  const rangeText = `${min}${unit}–${max}${unit}${defaultValue !== null ? ` · def ${defaultValue}${unit}` : ''}`;
  return `
    <div class="ibp-row" data-ibp-row="${esc(key)}">
      <div class="ibp-row-head">
        <span class="ibp-row-label">${esc(label)}</span>
        <span class="ibp-row-meta">${esc(hint || rangeText)}</span>
      </div>
      <div class="ibp-stepper">
        <button
          type="button"
          class="px-btn ibp-step-btn"
          data-ibp-action="${esc(action)}"
          data-ibp-key="${esc(key)}"
          data-ibp-delta="${esc(-step)}"
          data-testid="step-minus-${esc(key)}"
          aria-label="Decrease ${esc(label)}"
        >−${esc(step)}</button>
        <div class="ibp-step-val" data-ibp-val="${esc(key)}">${esc(disp)}</div>
        <button
          type="button"
          class="px-btn px-btn--green ibp-step-btn"
          data-ibp-action="${esc(action)}"
          data-ibp-key="${esc(key)}"
          data-ibp-delta="${esc(step)}"
          data-testid="step-plus-${esc(key)}"
          aria-label="Increase ${esc(label)}"
        >+${esc(step)}</button>
      </div>
    </div>
  `;
}

export function renderToggleRow({
  key,
  label,
  value,
  onLabel = 'ON',
  offLabel = 'OFF',
  hint = '',
  action = 'toggle',
  readOnly = false,
}) {
  const isOn = Boolean(value);
  return `
    <div class="ibp-row ibp-row--inline">
      <div class="ibp-row-copy">
        <span class="ibp-row-label">${esc(label)}</span>
        ${hint ? `<span class="ibp-row-meta">${esc(hint)}</span>` : ''}
      </div>
      <button
        type="button"
        class="px-btn ibp-toggle-btn ${isOn ? 'px-btn--green' : ''}"
        data-ibp-action="${esc(action)}"
        data-ibp-key="${esc(key)}"
        data-testid="toggle-${esc(key)}"
        ${readOnly ? 'disabled' : ''}
      >${esc(isOn ? onLabel : offLabel)}</button>
    </div>
  `;
}

export function renderOptionRow({
  key,
  label,
  value,
  options = [],
  hint = '',
  action = 'option',
  readOnly = false,
}) {
  return `
    <div class="ibp-row">
      <div class="ibp-row-head">
        <span class="ibp-row-label">${esc(label)}</span>
        ${hint ? `<span class="ibp-row-meta">${esc(hint)}</span>` : ''}
      </div>
      <div class="ibp-options">
        ${options.map((opt) => {
          const optVal = typeof opt === 'object' ? opt.value : opt;
          const optLabel = typeof opt === 'object' ? opt.label : String(opt).replace(/_/g, ' ').toUpperCase();
          const selected = String(optVal) === String(value);
          return `<button
            type="button"
            class="px-btn ibp-opt-btn ${selected ? 'px-btn--gold' : ''}"
            data-ibp-action="${esc(action)}"
            data-ibp-key="${esc(key)}"
            data-ibp-payload="${esc(optVal)}"
            ${readOnly ? 'disabled' : ''}
          >${esc(optLabel)}</button>`;
        }).join('')}
      </div>
    </div>
  `;
}

export function renderReadOnlyRow({ label, value, accent = '#FFB800' }) {
  return `
    <div class="ibp-row ibp-row--inline ibp-row--readonly">
      <span class="ibp-row-label">${esc(label)}</span>
      <span class="ibp-readonly-val" style="color:${esc(accent)};">${esc(value)}</span>
    </div>
  `;
}

export function renderConfirmBar({
  title = 'CONFIRM ACTION',
  message = 'Are you sure?',
  confirmLabel = 'CONFIRM',
  cancelLabel = 'CANCEL',
}) {
  return `
    <div class="ibp-confirm-box pixel-panel pixel-panel--pink" role="alertdialog" data-testid="ibp-confirm-bar">
      <div class="pixel-panel-header pixel-panel-header--pink">
        ${renderPixelIcon('warning', '#FFFFFF', 14)}
        <span>${esc(title)}</span>
      </div>
      <div class="ibp-confirm-msg">${esc(message)}</div>
      <div class="ibp-grid ibp-grid--2">
        <button type="button" class="px-btn" data-ibp-confirm="cancel" data-testid="ibp-confirm-cancel">${esc(cancelLabel)}</button>
        <button type="button" class="px-btn px-btn--pink" data-ibp-confirm="yes" data-testid="ibp-confirm-yes">${esc(confirmLabel)}</button>
      </div>
    </div>
  `;
}

export function renderListPicker({ items = [], emptyText = 'NO ITEMS FOUND' }) {
  if (!items.length) {
    return `<div class="muted ibp-empty">${esc(emptyText)}</div>`;
  }
  return `
    <div class="ibp-list">
      ${items.map((item) => `
        <div class="ibp-list-item">
          <div class="ibp-list-meta">
            <span class="ibp-list-title">${esc(item.title)}</span>
            ${item.sub ? `<span class="ibp-list-sub">${esc(item.sub)}</span>` : ''}
          </div>
          <div class="ibp-list-actions">${item.actionsHtml || ''}</div>
        </div>
      `).join('')}
    </div>
  `;
}

export const InlineButtonPanel = {
  renderBreadcrumb,
  renderActionButton,
  renderButtonGrid,
  renderStepperRow,
  renderToggleRow,
  renderOptionRow,
  renderReadOnlyRow,
  renderConfirmBar,
  renderListPicker,
};
