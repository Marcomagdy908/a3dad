import { Form } from "react-bootstrap";
import { CHECK_ITEMS } from "../types";
import type { CheckKey, CheckState } from "../types";

interface ChecklistFormProps {
  checks: CheckState;
  onChange: (key: CheckKey, checked: boolean) => void;
  disabled?: boolean;
  idPrefix?: string;
}

export function ChecklistForm({
  checks,
  onChange,
  disabled = false,
  idPrefix = "check",
}: ChecklistFormProps) {
  return (
    <div className="row g-2">
      {CHECK_ITEMS.map(({ key, label }) => {
        const inputId = `${idPrefix}-${key}`;
        const active = checks[key];
        return (
          <div className="col-6 col-sm-4" key={key}>
            <label
              htmlFor={inputId}
              className={`d-flex align-items-center gap-2 p-3 rounded border w-100 ${
                active
                  ? "border-primary bg-primary bg-opacity-10 fw-semibold"
                  : "border-secondary-subtle bg-white"
              }`}
              style={{ cursor: disabled ? "not-allowed" : "pointer" }}
            >
              <Form.Check
                type="checkbox"
                id={inputId}
                checked={active}
                disabled={disabled}
                onChange={(e) => onChange(key, e.target.checked)}
                className="m-0"
              />
              <span>{label}</span>
            </label>
          </div>
        );
      })}
    </div>
  );
}
