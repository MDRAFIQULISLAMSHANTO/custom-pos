/**
 * The sign-ins that private.demo_seed() makes, for practising. They are sample accounts:
 * Settings lists them only to the depot admin and only while the demo is loaded, and
 * Go live deletes the shop ones and refuses while the depot still has this password.
 */
export const DEMO_PASSWORD = "Admin@1234";

export type DemoLogin = {
  shop: string;
  /** The shop code staff type; the depot has no staff. */
  code: string;
  role: "depot_admin" | "shop_admin" | "staff";
  /** An email for an admin, a username for staff. */
  login: string;
  /** A password for an admin, a 6-digit PIN for staff. */
  secret: string;
  /** What an admin types to approve a wholesale sale. */
  approvalPin?: string;
};

const SHOPS: { shop: string; code: string; pin: string; staff: [string, string][] }[] = [
  { shop: "Sonapur Store", code: "sonapur", pin: "222222", staff: [["rahim", "123456"], ["karim", "234567"]] },
  { shop: "Feni Traders", code: "feni", pin: "333333", staff: [["jamal", "123456"], ["kamal", "234567"]] },
  { shop: "Kabirhat Store", code: "kabirhat", pin: "444444", staff: [["nasir", "123456"]] },
  { shop: "Companiganj Traders", code: "companiganj", pin: "555555", staff: [["babul", "123456"]] },
  { shop: "Begumganj Store", code: "begumganj", pin: "666666", staff: [["shiuli", "123456"]] },
  { shop: "Chatkhil Store", code: "chatkhil", pin: "777777", staff: [["mizan", "123456"]] },
  { shop: "Senbag Store", code: "senbag", pin: "888888", staff: [["shahin", "123456"]] },
  { shop: "Hatiya Store", code: "hatiya", pin: "999999", staff: [["rupali", "123456"]] },
];

export const DEMO_LOGINS: DemoLogin[] = [
  { shop: "Moon Star's Traders", code: "depot", role: "depot_admin", login: "admin@moonstar.test", secret: DEMO_PASSWORD, approvalPin: "111111" },
  ...SHOPS.flatMap(({ shop, code, pin, staff }): DemoLogin[] => [
    { shop, code, role: "shop_admin", login: `${code}.admin@moonstar.test`, secret: DEMO_PASSWORD, approvalPin: pin },
    ...staff.map(([login, secret]): DemoLogin => ({ shop, code, role: "staff", login, secret })),
  ]),
];
