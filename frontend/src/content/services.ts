// Louis Cluvon services, shared by the homepage cards and the
// Services page. There is no booking system: each service is
// arranged by contacting the store.

export type Service = {
  id: string;
  title: string;
  image: string;
  summary: string;
  details: string[];
};

export const SERVICES: Service[] = [
  {
    id: "collect-in-store",
    title: "Collect in Store",
    image: "/media/homepage/collect-in-store.webp",
    summary: "Order online and collect your pieces from a Louis Cluvon boutique.",
    details: [
      "Place your order online as usual, then contact us with your order number and the boutique you would like to collect from.",
      "We will let you know when your order is ready. Please bring the email address you ordered with.",
    ],
  },
  {
    id: "personalization",
    title: "Personalization",
    image: "/media/homepage/personalization.webp",
    summary: "Hot-stamped initials on selected leather goods.",
    details: [
      "Selected bags and small leather goods can carry up to three initials, hot-stamped in the colour of the hardware.",
      "Contact us before ordering so we can confirm the piece is eligible and agree the lettering.",
    ],
  },
  {
    id: "book-an-appointment",
    title: "Book an Appointment",
    image: "/media/homepage/book-appointment.webp",
    summary: "A private appointment with a client advisor.",
    details: [
      "Discover the collection, try sizes and discuss tailoring with a client advisor, in a boutique or by video call.",
      "Email us with two or three times that suit you and we will confirm one.",
    ],
  },
];

// The store's contact address. Change it here when the real
// mailbox exists; every page reads it from this constant.
export const CONTACT_EMAIL = "hello@louiscluvon.example";
