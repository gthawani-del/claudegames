# Per-truck build specs. Wheelbase, track and wheel radius match js/trucks.js so handling is unchanged.
P = dict(type='pickup', front=2.62, rear=2.62, zf=1.62, zr=-1.55, seams=(1.12, 0.06, -0.98))
S = dict(type='suv', front=2.42, rear=2.42, zf=1.45, zr=-1.38, seams=(1.12, 0.05, -1.08))
SPECS = {
 'saqr':   dict(P, paint='#8a0d14', number='300', livery='sunset', mudline=0.98, tail_text='S A Q R', tail_ar='الصقر',
                flare=(0.17, 0.10, 0.05), rail=(0.22, 0.14, 0.08), cage='red', lamps='round4', bedload='v8', exhaust=True, tubebumper=True),
 'oryx':   dict(P, paint='#1f3f99', number='120', livery='stripes', mudline=0.78, mud_amt=0.7, tail_text='O R Y X', tail_size=64,
                flare=(0.02, 0.02, 0.022), rail=(0.02, 0.02, 0.022), cage='rollbar', lamps='square2', bedload='spare', snorkel=True, tubebumper=True),
 'ghazal': dict(S, paint='#e3a417', number='200', livery='sunset', mudline=0.86, tail_text='G H A Z A L', tail_ar='الغزال', band_from=1.05, sun_z=-0.55,
                ar_z=-1.35, ar_y=1.30, ar_size=70, ar_col='#3a1608', flare=(0.03, 0.03, 0.03), rail=(0.03, 0.03, 0.03), rack='expedition', mudflaps=True, num_z=0.70),
 'wadi':   dict(S, paint='#4b5838', number='280', livery='plain', mudline=0.80, mud_amt=0.8, tail_text='W A D I', tail_ar='الوادي',
                flare=(0.03, 0.03, 0.03), rail=(0.03, 0.03, 0.03), rack='tent', bullbar=True, snorkel=True, num_z=0.62),
}
