
/**
 * ============================================================
 * FILE: frontend/src/components/AddressForm.tsx
 *
 * PURPOSE:
 * Let authenticated customers add delivery addresses.
 *
 * DATA FLOW:
 * Form -> addresses.ts -> Express -> Prisma -> PostgreSQL
 * ============================================================
 */

// ============================================================
// SECTION 1: IMPORTS
// ============================================================

import { useState, type FormEvent } from "react";

// SECTION 1: ADDRESS API IMPORTS
import {
    createCustomerAddress,
    updateCustomerAddress,
    type AddressInput,
    type CustomerAddress,
} from "../api/addresses";

// ============================================================
// SECTION 2: FORM PROPS
//
// initialAddress: Present when editing an existing address.
// onSaved: Runs after a successful create or update.
// ============================================================

type AddressFormProps = {
    initialAddress?: CustomerAddress;
    onSaved: (address: CustomerAddress) => void;
    onCancel: () => void;
};

// ============================================================
// SECTION 3: FORM FIELD TYPES
// ============================================================

type AddressFields = {
    label: string;
    recipientName: string;
    phone: string;
    line1: string;
    line2: string;
    city: string;
    region: string;
    postalCode: string;
    countryCode: string;
};

// ============================================================
// SECTION 4: REUSABLE ADDRESS FORM
// ============================================================

export default function AddressForm({
    initialAddress,
    onSaved,
    onCancel,
}: AddressFormProps) {

    // SECTION 4.1: PRE-FILL FIELDS WHEN EDITING
    const [fields, setFields] = useState<AddressFields>(() => ({
        label: initialAddress?.label ?? "",
        recipientName: initialAddress?.recipientName ?? "",
        phone: initialAddress?.phone ?? "",
        line1: initialAddress?.line1 ?? "",
        line2: initialAddress?.line2 ?? "",
        city: initialAddress?.city ?? "",
        region: initialAddress?.region ?? "",
        postalCode: initialAddress?.postalCode ?? "",
        countryCode: initialAddress?.countryCode ?? "",
    }));

    // SECTION 4.2: REQUEST STATUS
    const [isSaving, setIsSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    // ==========================================================
    // SECTION 5: UPDATE A FORM FIELD
    //
    // React stores each field value until submission.
    // ==========================================================

    function updateField(
        field: keyof AddressFields,
        value: string,
    ) {
        setFields((current) => ({
            ...current,
            [field]: value,
        }));
    }

    // ==========================================================
    // SECTION 6: SUBMIT NEW ADDRESS
    // ==========================================================

    async function handleSubmit(
        event: FormEvent<HTMLFormElement>,
    ) {
        event.preventDefault();

        if (isSaving) return;

        setIsSaving(true);
        setError(null);

        try {
            // SECTION 6.1: PREPARE VALIDATED FORM VALUES
            const input: AddressInput = {
                label: fields.label.trim() || null,
                recipientName: fields.recipientName.trim(),
                phone: fields.phone.trim() || null,
                line1: fields.line1.trim(),
                line2: fields.line2.trim() || null,
                city: fields.city.trim(),
                region: fields.region.trim() || null,
                postalCode: fields.postalCode.trim(),
                countryCode: fields.countryCode.trim().toUpperCase(),
            };

            // SECTION 6.2: CHOOSE CREATE OR UPDATE
            const savedAddress = initialAddress
                ? await updateCustomerAddress(initialAddress.id, input)
                : await createCustomerAddress(input);

            // SECTION 6.3: INFORM THE ADDRESS BOOK
            onSaved(savedAddress);

        } catch (requestError) {
            // SECTION 6.4: DISPLAY SERVER ERRORS
            setError(
                requestError instanceof Error
                    ? requestError.message
                    : "Unable to save your address.",
            );

        } finally {
            setIsSaving(false);
        }
    }

    // ==========================================================
    // SECTION 7: FORM INTERFACE
    // ==========================================================

    return (
        <form
            className="lc-address-form"
            onSubmit={(event) => void handleSubmit(event)}
        >
            {/* SECTION 7: FORM TITLE */}
            <h2>
                {initialAddress ? "Edit Address" : "Add a New Address"}
            </h2>

            <div className="lc-address-form-grid">

                {/* SECTION 7.1: ADDRESS LABEL */}
                <div className="lc-address-field">
                    <label htmlFor="address-label">
                        Address Label
                    </label>
                    <input
                        id="address-label"
                        type="text"
                        maxLength={60}
                        placeholder="Home, Office..."
                        value={fields.label}
                        onChange={(event) =>
                            updateField("label", event.target.value)
                        }
                    />
                </div>

                {/* SECTION 7.2: RECIPIENT NAME */}
                <div className="lc-address-field">
                    <label htmlFor="address-recipient">
                        Recipient Name *
                    </label>
                    <input
                        id="address-recipient"
                        type="text"
                        required
                        maxLength={120}
                        autoComplete="name"
                        value={fields.recipientName}
                        onChange={(event) =>
                            updateField("recipientName", event.target.value)
                        }
                    />
                </div>

                {/* SECTION 7.3: PHONE NUMBER */}
                <div className="lc-address-field">
                    <label htmlFor="address-phone">
                        Phone Number
                    </label>
                    <input
                        id="address-phone"
                        type="tel"
                        maxLength={40}
                        autoComplete="tel"
                        value={fields.phone}
                        onChange={(event) =>
                            updateField("phone", event.target.value)
                        }
                    />
                </div>

                {/* SECTION 7.4: STREET ADDRESS */}
                <div className="lc-address-field">
                    <label htmlFor="address-line1">
                        Street Address *
                    </label>
                    <input
                        id="address-line1"
                        type="text"
                        required
                        maxLength={200}
                        autoComplete="address-line1"
                        value={fields.line1}
                        onChange={(event) =>
                            updateField("line1", event.target.value)
                        }
                    />
                </div>

                {/* SECTION 7.5: APARTMENT OR BUILDING */}
                <div className="lc-address-field">
                    <label htmlFor="address-line2">
                        Apartment / Building
                    </label>
                    <input
                        id="address-line2"
                        type="text"
                        maxLength={200}
                        autoComplete="address-line2"
                        value={fields.line2}
                        onChange={(event) =>
                            updateField("line2", event.target.value)
                        }
                    />
                </div>

                {/* SECTION 7.6: CITY */}
                <div className="lc-address-field">
                    <label htmlFor="address-city">
                        City *
                    </label>
                    <input
                        id="address-city"
                        type="text"
                        required
                        maxLength={100}
                        autoComplete="address-level2"
                        value={fields.city}
                        onChange={(event) =>
                            updateField("city", event.target.value)
                        }
                    />
                </div>

                {/* SECTION 7.7: REGION */}
                <div className="lc-address-field">
                    <label htmlFor="address-region">
                        State / Province / Region
                    </label>
                    <input
                        id="address-region"
                        type="text"
                        maxLength={100}
                        autoComplete="address-level1"
                        value={fields.region}
                        onChange={(event) =>
                            updateField("region", event.target.value)
                        }
                    />
                </div>

                {/* SECTION 7.8: POSTAL CODE */}
                <div className="lc-address-field">
                    <label htmlFor="address-postal">
                        Postal Code *
                    </label>
                    <input
                        id="address-postal"
                        type="text"
                        required
                        maxLength={32}
                        autoComplete="postal-code"
                        value={fields.postalCode}
                        onChange={(event) =>
                            updateField("postalCode", event.target.value)
                        }
                    />
                </div>

                {/* SECTION 7.9: COUNTRY CODE */}
                <div className="lc-address-field">
                    <label htmlFor="address-country">
                        Country Code *
                    </label>
                    <input
                        id="address-country"
                        type="text"
                        required
                        maxLength={2}
                        pattern="[A-Za-z]{2}"
                        placeholder="IN, GB, US..."
                        title="Enter a two-letter country code."
                        value={fields.countryCode}
                        onChange={(event) =>
                            updateField("countryCode", event.target.value)
                        }
                    />
                </div>

            </div>

            {/* SECTION 7.10: SAVE ERROR */}
            {error && (
                <p className="lc-address-error" role="alert">
                    {error}
                </p>
            )}

            {/* SECTION 7.11: FORM ACTIONS */}
            <div className="lc-address-form-actions">
                <button
                    type="button"
                    className="lc-address-cancel"
                    onClick={onCancel}
                    disabled={isSaving}
                >
                    Cancel
                </button>

                <button
                    type="submit"
                    className="lc-address-button"
                    disabled={isSaving}
                >
                    {isSaving
                        ? "Saving..."
                        : initialAddress
                            ? "Save Changes"
                            : "Save Address"}
                </button>
            </div>
        </form>
    );
}
