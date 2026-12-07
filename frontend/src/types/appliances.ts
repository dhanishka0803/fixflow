export type ApplianceKey =
  | 'washing_machine'
  | 'television'
  | 'refrigerator'
  | 'fan'
  | 'air_conditioner'
  | 'microwave_oven'

export type ApplianceInfo = {
  key: ApplianceKey
  label: string
  icon: string
  symptoms: [string, string][]
}

export const APPLIANCES: ApplianceInfo[] = [
  {
    key: 'washing_machine',
    label: 'Washing Machine',
    icon: '🫧',
    symptoms: [
      ['not_draining', 'Not draining'],
      ['not_spinning', 'Not spinning'],
      ['not_starting', 'Not starting'],
      ['leaking', 'Leaking water'],
      ['noisy', 'Making unusual noise'],
      ['not_cleaning', 'Not cleaning properly'],
      ['other', 'Other problem'],
    ],
  },
  {
    key: 'television',
    label: 'Television',
    icon: '📺',
    symptoms: [
      ['no_picture', 'No picture'],
      ['no_sound', 'No sound'],
      ['flickering', 'Screen flickering'],
      ['not_turning_on', 'Not turning on'],
      ['remote_not_working', 'Remote not working'],
      ['lines_on_screen', 'Lines on screen'],
      ['other', 'Other problem'],
    ],
  },
  {
    key: 'refrigerator',
    label: 'Refrigerator',
    icon: '🧊',
    symptoms: [
      ['not_cooling', 'Not cooling'],
      ['leaking', 'Leaking water'],
      ['noisy', 'Making unusual noise'],
      ['not_starting', 'Not starting'],
      ['freezing_food', 'Freezing food in fridge'],
      ['ice_maker_issue', 'Ice maker issue'],
      ['other', 'Other problem'],
    ],
  },
  {
    key: 'fan',
    label: 'Fan',
    icon: '🌀',
    symptoms: [
      ['not_spinning', 'Not spinning'],
      ['noisy', 'Making unusual noise'],
      ['not_starting', 'Not starting'],
      ['speed_issue', 'Speed not changing'],
      ['wobbling', 'Wobbling or unstable'],
      ['other', 'Other problem'],
    ],
  },
  {
    key: 'air_conditioner',
    label: 'Air Conditioner',
    icon: '❄️',
    symptoms: [
      ['not_cooling', 'Not cooling'],
      ['not_starting', 'Not starting'],
      ['leaking', 'Leaking water'],
      ['noisy', 'Making unusual noise'],
      ['bad_smell', 'Bad smell'],
      ['remote_not_working', 'Remote not working'],
      ['other', 'Other problem'],
    ],
  },
  {
    key: 'microwave_oven',
    label: 'Microwave Oven',
    icon: '📡',
    symptoms: [
      ['not_heating', 'Not heating food'],
      ['not_starting', 'Not starting'],
      ['sparking', 'Sparking inside'],
      ['turntable_not_spinning', 'Turntable not spinning'],
      ['door_issue', 'Door not closing properly'],
      ['noisy', 'Making unusual noise'],
      ['other', 'Other problem'],
    ],
  },
]

export function getAppliance(key: string): ApplianceInfo | undefined {
  return APPLIANCES.find((a) => a.key === key)
}
