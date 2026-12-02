// Credential types an admin can check, with the public registry to check
// them in. Pages always name the exact credential and registry, never a
// generic "verified".

export interface CredentialType {
    zh: string;
    en: string;
    registry: string;
}

export const CREDENTIAL_TYPES: Record<string, CredentialType> = {
    REAL_ESTATE_AGENT: { zh: '房地产经纪注册', en: 'Real estate registration', registry: 'RECO' },
    MORTGAGE_AGENT: { zh: '房贷经纪执照', en: 'Mortgage agent/broker licence', registry: 'FSRA' },
    LIFE_INSURANCE: { zh: '人寿及健康保险执照', en: 'Life & health insurance licence', registry: 'FSRA' },
    GENERAL_INSURANCE: { zh: '财产保险经纪执照', en: 'General insurance broker licence', registry: 'RIBO' },
    FINANCIAL_PLANNER: { zh: '理财规划师资格', en: 'Financial planner title', registry: 'FSRA' },
    LAWYER: { zh: '律师执照', en: 'Lawyer licence', registry: 'LSO' },
    PARALEGAL: { zh: '法律助理执照', en: 'Paralegal licence', registry: 'LSO' },
    ACCOUNTANT: { zh: '注册会计师', en: 'Chartered Professional Accountant', registry: 'CPA Ontario' },
    FUNERAL: { zh: '殡葬服务执照', en: 'Funeral services licence', registry: 'BAO' },
    HEALTHPRO: { zh: '医疗健康执业注册', en: 'Health profession registration', registry: '' },
    ELECTRICIAN: { zh: '电工执照', en: 'Electrical contractor licence', registry: 'ESA' },
    GAS_HVAC: { zh: '燃气暖通执照', en: 'Gas/HVAC licence', registry: 'TSSA' },
    CHARITY: { zh: '注册慈善机构', en: 'Registered charity', registry: 'CRA' },
    BUSINESS_REGISTRATION: { zh: '商业注册', en: 'Business registration', registry: 'Ontario Business Registry' },
    OTHER: { zh: '其他资质', en: 'Other credential', registry: '' },
};

export const credentialLabel = (type: string, zh: boolean) => {
    const t = CREDENTIAL_TYPES[type];
    return t ? (zh ? t.zh : t.en) : type;
};
