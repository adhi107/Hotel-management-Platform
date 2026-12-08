export const demoPresetsEnabled = import.meta.env.DEV;
export const demoPassword = '12345';

export const demoUsernames = {
  owner: 'admin',
  cashier: 'cashier',
  chef: 'Headchef',
  admin: 'superadmin',
};

export type DemoRole = keyof typeof demoUsernames;
