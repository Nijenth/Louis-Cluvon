
/**
 * ============================================================
 * FILE: frontend/src/pages/AddressBookPage.tsx
 *
 * PURPOSE:
 * Display saved delivery addresses belonging to the
 * currently authenticated Louis Cluvon customer.
 *
 * DATA FLOW:
 * React -> Express -> Prisma -> PostgreSQL
 *
 * CURRENT FEATURES:
 * - Authentication check
 * - Load saved addresses
 * - Display addresses or an empty state
 * - Display API errors
 * ============================================================
 */

// ============================================================
// SECTION 1: IMPORTS
// ============================================================

import { useEffect, useState } from "react";
import { Link } from "react-router";

import { useAuth } from "../auth/AuthContext";

// ============================================================
// SECTION: CUSTOMER ADDRESS API FUNCTIONS
// ============================================================

import {
    getCustomerAddresses,
    deleteCustomerAddress,
    type CustomerAddress,
} from "../api/addresses";

import "./AddressBookPage.css";

// SECTION: CUSTOMER ADDRESS CREATION FORM
import AddressForm from "../components/AddressForm";
import { countryName } from "../utils/country";
import { usePageTitle } from "../utils/usePageTitle";

// ============================================================
// SECTION 2: ADDRESS BOOK COMPONENT
// ============================================================

export default function AddressBookPage() {
  usePageTitle("Address Book");
    // SECTION 2.1: READ AUTHENTICATED CUSTOMER
    const { user, isLoading: isLoadingAuth } = useAuth();

    // SECTION 2.2: ADDRESS STATE
    const [addresses, setAddresses] = useState<CustomerAddress[]>([]);
    const [isLoadingAddresses, setIsLoadingAddresses] = useState(true);
    const [error, setError] = useState<string | null>(null);
    // SECTION: CONTROL THE ADD ADDRESS FORM
    const [isAddingAddress, setIsAddingAddress] = useState(false);

    // SECTION: TRACK THE ADDRESS BEING EDITED
    const [editingAddress, setEditingAddress] =
        useState<CustomerAddress | null>(null);

    // ============================================================
    // SECTION: ADDRESS DELETION STATE
    //
    // confirmDeleteId: Which address requires confirmation?
    // deletingAddressId: Which address is currently being removed?
    // deleteError: Display deletion failures without hiding the list.
    // ============================================================

    const [confirmDeleteId, setConfirmDeleteId] =
        useState<string | null>(null);

    const [deletingAddressId, setDeletingAddressId] =
        useState<string | null>(null);

    const [deleteError, setDeleteError] =
        useState<string | null>(null);

    const userId = user?.id;

    // ==========================================================
    // SECTION 3: LOAD ADDRESSES FROM THE BACKEND
    //
    // useEffect runs when the authenticated customer changes.
    // We never supply a userId to the API.
    // Express determines ownership from the session cookie.
    // ==========================================================

    useEffect(() => {
        let active = true;

        // SECTION: RESET OPEN FORMS WHEN CUSTOMER CHANGES
        setIsAddingAddress(false);
        setEditingAddress(null);

        // SECTION 3.1: CLEAR DATA WHEN SIGNED OUT
        if (!userId) {
            setAddresses([]);
            setError(null);
            setIsLoadingAddresses(false);
            return;
        }

        // SECTION 3.2: BEGIN ADDRESS REQUEST
        setAddresses([]);
        setIsLoadingAddresses(true);
        setError(null);

        // SECTION 3.3: REQUEST SAVED ADDRESSES
        getCustomerAddresses()
            .then((savedAddresses) => {
                if (!active) return;

                setAddresses(savedAddresses);
            })
            .catch((requestError: unknown) => {
                if (!active) return;

                setError(
                    requestError instanceof Error
                        ? requestError.message
                        : "Unable to load your addresses.",
                );
            })
            .finally(() => {
                if (!active) return;

                setIsLoadingAddresses(false);
            });

        // SECTION 3.4: IGNORE RESULTS AFTER UNMOUNT
        return () => {
            active = false;
        };
    }, [userId]);


    /**
     * ============================================================
     * SECTION: DELETE SAVED ADDRESS
     *
     * PURPOSE:
     * - Remove an address using our authenticated DELETE API.
     * - Update the displayed list after successful deletion.
     * - Show an error if the request fails.
     *
     * SECURITY:
     * Express verifies customer ownership before deleting.
     * ============================================================
     */

    async function handleDeleteAddress(addressId: string) {

        // SECTION 1: PREVENT REPEATED DELETE REQUESTS
        if (deletingAddressId !== null) {
            return;
        }

        // SECTION 2: BEGIN DELETE OPERATION
        setDeletingAddressId(addressId);
        setDeleteError(null);

        try {

            // SECTION 3: DELETE FROM POSTGRESQL THROUGH EXPRESS
            await deleteCustomerAddress(addressId);

            // SECTION 4: REMOVE ONLY THE DELETED ADDRESS
            // FROM THE REACT LIST
            setAddresses((current) =>
                current.filter((address) => address.id !== addressId),
            );

            // SECTION 5: CLOSE THE CONFIRMATION PANEL
            setConfirmDeleteId(null);

            // SECTION 6: CLOSE THE EDIT FORM IF NECESSARY
            setEditingAddress((current) =>
                current?.id === addressId ? null : current,
            );

        } catch (requestError: unknown) {

            // SECTION 7: DISPLAY SERVER OR NETWORK ERRORS
            setDeleteError(
                requestError instanceof Error
                    ? requestError.message
                    : "Unable to delete this address.",
            );

        } finally {

            // SECTION 8: END DELETE OPERATION
            setDeletingAddressId(null);
        }
    }


    // ==========================================================
    // SECTION 4: ADDRESS BOOK INTERFACE
    // ==========================================================

    return (
        <main className="lc-address-page">
            <div className="lc-address-shell">

                {/* SECTION 4.1: RETURN TO ACCOUNT */}
                <Link to="/account" className="lc-address-back">
                    ← Back to Your Account
                </Link>

                {/* SECTION 4.2: PAGE HEADING */}
                <header className="lc-address-heading">
                    <p className="lc-address-eyebrow">
                        LOUIS CLUVON · ACCOUNT
                    </p>

                    <h1>Your Address Book</h1>

                    <p>
                        Manage the delivery destinations associated
                        with your account.
                    </p>
                </header>


                {/* ========================================================
    SECTION: ADDRESS BOOK FORM CONTROLS

    Only show forms after authentication and loading.
    ======================================================== */}

                {!isLoadingAuth && user && !isLoadingAddresses && !error && (
                    <>
                        {/* SECTION: OPEN ADD FORM */}
                        {!isAddingAddress && !editingAddress && (
                            <div className="lc-address-toolbar">
                                <button
                                    type="button"
                                    className="lc-address-button"
                                    onClick={() => setIsAddingAddress(true)}
                                >
                                    Add New Address
                                </button>
                            </div>
                        )}

                        {/* SECTION: CREATE NEW ADDRESS */}
                        {isAddingAddress && (
                            <AddressForm
                                key="new-address"
                                onCancel={() => setIsAddingAddress(false)}
                                onSaved={(newAddress) => {
                                    // Add the new address to the displayed list.
                                    setAddresses((current) => [
                                        newAddress,
                                        ...current,
                                    ]);

                                    setIsAddingAddress(false);
                                }}
                            />
                        )}

                        {/* SECTION: EDIT EXISTING ADDRESS */}
                        {editingAddress && (
                            <AddressForm
                                key={editingAddress.id}
                                initialAddress={editingAddress}
                                onCancel={() => setEditingAddress(null)}
                                onSaved={(updatedAddress) => {
                                    // Replace only the address that was edited.
                                    setAddresses((current) =>
                                        current.map((address) =>
                                            address.id === updatedAddress.id
                                                ? updatedAddress
                                                : address,
                                        ),
                                    );

                                    // Close the editing form.
                                    setEditingAddress(null);
                                }}
                            />
                        )}
                    </>
                )}


                {/* SECTION 4.3: VERIFYING LOGIN SESSION */}
                {isLoadingAuth ? (
                    <p role="status">Checking your account...</p>

                ) : !user ? (

                    /* SECTION 4.4: CUSTOMER NOT SIGNED IN */
                    <section className="lc-address-empty">
                        <h2>Sign In Required</h2>

                        <p>
                            Sign in to view your saved delivery addresses.
                        </p>

                        <Link to="/login" className="lc-address-button">
                            Sign In
                        </Link>
                    </section>

                ) : isLoadingAddresses ? (

                    /* SECTION 4.5: LOADING ADDRESSES */
                    <p role="status">Loading your addresses...</p>

                ) : error ? (

                    /* SECTION 4.6: API ERROR */
                    <p className="lc-address-error" role="alert">
                        {error}
                    </p>

                ) : addresses.length === 0 ? (

                    /* SECTION 4.7: EMPTY ADDRESS BOOK */
                    <section className="lc-address-empty">
                        <h2>No Saved Addresses</h2>

                        <p>
                            You haven't added a delivery address yet.
                        </p>
                    </section>

                ) : (

                    /* SECTION 4.8: SAVED ADDRESS LIST */
                    <section
                        className="lc-address-grid"
                        aria-label="Saved delivery addresses"
                    >
                        {addresses.map((address) => (
                            <article
                                key={address.id}
                                className="lc-address-card"
                            >
                                {/* SECTION 4.9: ADDRESS LABEL */}
                                <h2>
                                    {address.label || "Saved Address"}
                                </h2>

                                {/* SECTION 4.10: RECIPIENT */}
                                <p className="lc-address-recipient">
                                    {address.recipientName}
                                </p>

                                {/* SECTION 4.11: DELIVERY DETAILS */}
                                <address className="lc-address-details">
                                    <span>{address.line1}</span>

                                    {address.line2 && (
                                        <span>{address.line2}</span>
                                    )}

                                    <span>
                                        {address.city}
                                        {address.region ? `, ${address.region}` : ""}
                                    </span>

                                    <span>{address.postalCode}</span>
                                    <span>{countryName(address.countryCode)}</span>

                                    {address.phone && (
                                        <span>{address.phone}</span>
                                    )}
                                </address>


                                {/* =====================================================
    SECTION: ADDRESS CARD ACTION BUTTONS
    ===================================================== */}

                                <div className="lc-address-card-actions">

                                    {/* SECTION 1: EDIT ADDRESS */}
                                    <button
                                        type="button"
                                        className="lc-address-edit"
                                        disabled={deletingAddressId !== null}
                                        onClick={() => {
                                            setIsAddingAddress(false);
                                            setConfirmDeleteId(null);
                                            setDeleteError(null);
                                            setEditingAddress(address);
                                        }}
                                    >
                                        Edit Address
                                    </button>

                                    {/* SECTION 2: REQUEST DELETE CONFIRMATION */}
                                    <button
                                        type="button"
                                        className="lc-address-delete"
                                        disabled={deletingAddressId !== null}
                                        onClick={() => {
                                            setDeleteError(null);
                                            setConfirmDeleteId(address.id);
                                            setEditingAddress(null);
                                            setIsAddingAddress(false);
                                        }}
                                    >
                                        Delete Address
                                    </button>

                                </div>

                                {/* =====================================================
  SECTION 3: INLINE DELETE CONFIRMATION
  ===================================================== */}

                                {confirmDeleteId === address.id && (
                                    <div
                                        className="lc-address-delete-confirm"
                                        role="group"
                                        aria-label="Confirm address deletion"
                                    >

                                        <p className="lc-address-delete-title">
                                            Delete this saved address?
                                        </p>

                                        <p className="lc-address-delete-description">
                                            This action cannot be undone.
                                        </p>

                                        {/* SECTION 4: DISPLAY DELETION ERRORS */}
                                        {deleteError && (
                                            <p className="lc-address-error" role="alert">
                                                {deleteError}
                                            </p>
                                        )}

                                        {/* SECTION 5: CONFIRMATION ACTIONS */}
                                        <div className="lc-address-delete-actions">

                                            <button
                                                type="button"
                                                className="lc-address-cancel"
                                                disabled={deletingAddressId !== null}
                                                onClick={() => {
                                                    setConfirmDeleteId(null);
                                                    setDeleteError(null);
                                                }}
                                            >
                                                Cancel
                                            </button>

                                            <button
                                                type="button"
                                                className="lc-address-confirm-delete"
                                                disabled={deletingAddressId !== null}
                                                onClick={() => {
                                                    void handleDeleteAddress(address.id);
                                                }}
                                            >
                                                {deletingAddressId === address.id
                                                    ? "Deleting..."
                                                    : "Confirm Delete"}
                                            </button>

                                        </div>
                                    </div>
                                )}


                            </article>
                        ))}
                    </section>
                )}

            </div>
        </main>
    );
}