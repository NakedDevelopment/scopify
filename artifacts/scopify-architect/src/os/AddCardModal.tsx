import { OsIcon } from "./osIcons";

export function AddCardModal({ open, onClose, onSave }: { open: boolean; onClose: () => void; onSave: () => void }) {
  if (!open) return null;
  return (
    <div className="scrim" role="dialog" aria-modal>
      <div className="modal">
        <p className="eb">Card on file</p>
        <h2 className="h2" style={{ fontSize: 30 }}>
          Add a card to <span className="it">start accepting.</span>
        </h2>
        <p className="help" style={{ fontSize: 15, margin: "12px 0 22px" }}>
          $99 per 30-day cycle, and $399 per consultation once your free period ends. Nothing is charged today.
        </p>
        <div className="stripe">
          <input placeholder="Card number" defaultValue="4242 4242 4242 4242" readOnly />
          <input placeholder="MM / YY" defaultValue="08 / 29" readOnly />
          <input placeholder="CVC" defaultValue="123" readOnly />
        </div>
        <p className="help">
          <OsIcon name="lock" size={13} /> Payments by Stripe.
        </p>
        <div className="row" style={{ marginTop: 22 }}>
          <button type="button" className="btn btn-d" onClick={onSave}>
            Save card
          </button>
          <button type="button" className="btn btn-g" onClick={onClose}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}