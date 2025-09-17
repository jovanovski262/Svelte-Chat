export const knownUsers = {
    daniel02: {
      name: 'Daniel',
      token: import.meta.env.VITE_APP_TOKEN_D
    },
    Stefan: {
      name: 'Stefan',
      token: import.meta.env.VITE_APP_TOKEN_S
    },
    Ana: {
      name: 'Ana',
      token: import.meta.env.VITE_APP_TOKEN_A
    },
    Iva: {
      name: 'Iva',
      token: import.meta.env.VITE_APP_TOKEN_I
    },
    Marko: {
      name: 'Marko',
      token: import.meta.env.VITE_APP_TOKEN_M
    },

  };
  
  export function getUserInfo(username: string) {
    return knownUsers[username];
  }