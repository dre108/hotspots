import { useId } from "react";

// A labelled input with an optional hint and an optional error message.
// aria-describedby makes screen readers read the hint and error along with
// the label; aria-invalid announces that the field needs fixing.
// as="select" makes it a dropdown instead (pass the <option>s as children),
// with the same label, hint and error wiring.
export default function FormField({ label, hint, error, as: Control = "input", ...controlProps }) {
    const id = useId();
    const hintId = `${id}-hint`;
    const errorId = `${id}-error`;
    const describedBy = [hint && hintId, error && errorId].filter(Boolean).join(" ") || undefined;

    return (
        <div className="form-field">
            <label htmlFor={id}>{label}</label>
            <Control id={id} aria-invalid={error ? true : undefined} aria-describedby={describedBy} {...controlProps} />
            {hint && (
                <p id={hintId} className="form-hint">
                    {hint}
                </p>
            )}
            {error && (
                <p id={errorId} className="form-error">
                    {error}
                </p>
            )}
        </div>
    );
}
