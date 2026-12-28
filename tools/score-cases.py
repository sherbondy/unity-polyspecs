"""Emit typed Unity calls for a fixed list of collection scenarios.

The test compiler sees direct calls to every public Format overload and set
extension. Python never calculates the formatted strings or set contents.
"""
from itertools import product


def format_calls():
    variants = [
        ['-1582', '0', '44519', '-879'],
        ['-32.75f', '42.125f', '4.5f', '0.0625f'],
        ['"Rêve"', '"🏆"', '"夜"', '"Blå"'],
        ['north', 'south', 'east', 'west'],
    ]
    for n in range(1, 5):
        # Unity returns a 128-byte value for 1-3 arguments and a
        # 512-byte value for 4. Use different types in the generic slots.
        label = 'row' + str(n)
        for choice in product(range(4), repeat=n):
            args = ', '.join(variants[k][i] for i, k in enumerate(choice))
            yield 'Score(FixedString.Format(' + label + ', ' + args + '));'


def set_sources():
    for width in (32, 64, 128, 512, 4096):
        yield 'FixedList' + str(width) + 'Bytes', False
    yield 'NativeArray', False
    yield 'NativeList', False
    yield 'UnsafeList', False
    for prefix, wide, readonly in product(('Native', 'Unsafe'), ('', 'Parallel'), (False, True)):
        yield prefix + wide + 'HashSet', readonly


def sets():
    for prefix, wide in product(('Native', 'Unsafe'), ('', 'Parallel')):
        dest = prefix + wide + 'HashSet'
        count = 'Count()' if wide else 'Count'
        for src, ro in set_sources():
            if dest.startswith('Unsafe') or src.startswith('Unsafe'):
                api = 'Unity.Collections.LowLevel.Unsafe.HashSetExtensions'
            else:
                api = 'Unity.Collections.HashSetExtensions'
            setup = ['var target=new ' + dest + '<int>(16,Allocator.Temp);']
            generic = src + '<int>'
            if src == 'NativeArray':
                setup.append('var x=new NativeArray<int>(new[]{2,3,7,11},Allocator.Temp);')
            else:
                arg = '' if src.startswith('Fixed') else '8,Allocator.Temp'
                setup += ['var x=new ' + generic + '(' + arg + ');',
                          'x.Add(2);x.Add(3);x.Add(7);x.Add(11);']
            setup.append('try{')
            for i, op in enumerate(('UnionWith', 'ExceptWith', 'IntersectWith')):
                source = 'x.AsReadOnly()' if ro else 'x'
                setup += ['    Seed(ref target);',
                          '    ' + api + '.' + op + '(ref target,' + source + ');',
                          f'    Observe({i},target.{count},Roster(target));']
            setup += ['}finally{', '    target.Dispose();']
            if not src.startswith('Fixed'):
                setup.append('    x.Dispose();')
            setup.append('}')
            yield setup


def copy_calls():
    for a, b in [('from', 'next'), ('from.AsReadOnly()', 'next'), ('fresh', 'next'),
                 ('from', 'managed'), ('from.AsReadOnly()', 'managed')]:
        for method in range(3):
            args = [(a, b), (a, b, '4'), (a, '2', b, '1', '3')][method]
            yield 'Reset();'
            yield 'NativeArray<int>.Copy(' + ','.join(args) + ');'
            yield 'ObserveCopy(' + ('next.ToArray()' if b == 'next' else b) + ',' + str(method) + ');'


def source():
    lines = ['// Generated in the private test project by tools/score-cases.py.',
             'using Unity.Collections;', 'using Unity.Collections.LowLevel.Unsafe;', '',
             'public sealed partial class ScoreboardTrial', '{']
    def put(text):
        lines.append('    ' + text)
    for prefix, wide in product(('Native', 'Unsafe'), ('', 'Parallel')):
        dest = prefix + wide + 'HashSet<int>'
        put('static void Seed(ref ' + dest + ' x){x.Clear();x.Add(1);x.Add(3);x.Add(5);x.Add(7);}')
        put('static int Roster(' + dest + ' x){')
        put('    int v=0;for(int k=0;k<12;k++)if(x.Contains(k))v|=1<<k;return v;')
        put('}')
    calls = list(format_calls())
    batches = [calls[:4]] + [calls[i:i+8] for i in range(4, len(calls), 8)]
    actions = list(sets())
    assert len(calls) == 340 and len(batches) == 43 and len(actions) == 64
    for j, rows in enumerate((batches, actions)):
        method = 'Labels' if j == 0 else 'Rosters'
        put('void ' + method + '(int index){')
        put('    switch(index){')
        for i, body in enumerate(rows):
            put(f'        case {i}:')
            if j:
                put('            Set' + str(i) + '();')
            else:
                for line in body:
                    put('            ' + line)
            put('            return;')
        put('    }')
        put('}')
    for i, body in enumerate(actions):
        put('void Set' + str(i) + '(){')
        for line in body:
            put('    ' + line)
        put('}')
    put('void Copies(){')
    put('    var fresh=new[]{11,22,33,44,55,66};')
    put('    var managed=new int[6];')
    put('    var from=new NativeArray<int>(fresh,Allocator.Temp);')
    put('    var next=new NativeArray<int>(6,Allocator.Temp);')
    put('    void Reset(){for(int i=0;i<6;i++){next[i]=-1;managed[i]=-1;}}')
    put('    try{')
    for line in copy_calls():
        put('        ' + line)
    put('    }finally{from.Dispose();next.Dispose();}')
    put('}')
    lines.append('}')
    return (chr(10).join(lines)+chr(10)).encode()
